/**
 * vuepress-plugin-ogimage —— VuePress 2 插件
 *
 * 在构建时为每篇文章自动生成 Open Graph 分享卡片图（默认 1200x630 PNG/JPEG），
 * 并向页面 <head> 注入 <meta property="og:image"> 与 <meta name="twitter:image">。
 *
 * 特性：
 * - 基于 satori 服务端渲染，无 Puppeteer / 无头浏览器依赖；
 * - 读取 frontmatter 的 title / description / author / date / image；
 *   frontmatter 已提供 image 时跳过生成、直接引用该图片；
 * - frontmatter ogimage: false 可单页禁用；ogimage 对象可单页覆盖配色与行数；
 * - 标题过长自动换行，超出最大行数截断加省略号，不溢出画布；
 * - og:image 基于 hostname + siteData.base 补全为绝对 HTTPS 路径；
 * - 构建时打印生成数量统计；缺标题的页面输出中文警告与文件路径；
 * - 增量构建缓存：内容 / 配置 / 字体 / 模板指纹未变化的页面不重复生成；
 * - dev 模式监听页面变更：新建/更新即时重生成，删除时清理产物与缓存。
 *
 * License: Apache-2.0, Author: 科技酱 (TechSauce) https://github.com/techjiang/
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type {
  App,
  HeadConfig,
  Page,
  PageFrontmatter,
  Plugin,
} from '@vuepress/core'
import { renderOGImage } from './render.js'
import { CACHE_VERSION, loadCache, saveCache } from './cache.js'
import {
  computeFontDigest,
  joinURL,
  loadFonts,
  resolveLogo,
  resolveOptions,
  sha1,
  shortHash,
} from './utils.js'
import type {
  CacheData,
  ManifestImage,
  OgimageFrontmatterOverrides,
  OgimageOptions,
  OgManifest,
  PageTarget,
  ResolvedOptions,
  SatoriFont,
  TemplateContext,
} from './types.js'

// 重新导出：类型 / 工具（自定义模板可直接使用）/ 手动渲染函数
export type {
  OgimageOptions,
  OgimageFrontmatterOverrides,
  Template,
  TemplateContext,
  SatoriNode,
  FontItem,
  ManifestImage,
  OgManifest,
} from './types.js'
export {
  defaultTemplate,
  renderOGImage,
} from './render.js'
export { joinURL, joinLines, normalizeHostname, wrapText } from './utils.js'

/** 插件名：符合 VuePress 官方市场 vuepress-plugin-* 命名规范 */
export const PLUGIN_NAME = 'vuepress-plugin-ogimage'

/** 日志前缀 */
const LOG = `[${PLUGIN_NAME}]`

/** ANSI 颜色 */
const YELLOW = '\u001b[33m'
const RED = '\u001b[31m'
const RESET = '\u001b[0m'

/**
 * 插件工厂函数
 *
 * @example
 * import { ogimagePlugin } from 'vuepress-plugin-ogimage'
 * plugins: [ogimagePlugin({ hostname: 'www.asoe.cn', siteName: '科技酱的博客' })]
 */
export const ogimagePlugin = (userOptions: OgimageOptions = {}): Plugin => {
  // 解析默认值（模板、字号、配色、格式等）
  const options = resolveOptions(userOptions)

  // dev 模式下的记忆化资源：字体与 Logo 全构建期只加载一次
  let fontsPromise: Promise<SatoriFont[]> | null = null

  const getFonts = (app: App): Promise<SatoriFont[]> => {
    const cacheDir = path.join(app.dir.cache(), 'plugin-ogimage')
    fontsPromise ??= loadFonts(options, cacheDir)
    return fontsPromise
  }

  /**
   * 页面创建时同步注入 og:image / twitter:image <meta> 标签。
   * 文件名由页面相对路径确定性推导，因此即使图片尚未落盘，
   * 也能先注入正确的 URL（图片在 onInitialized / onPageUpdated 中生成）。
   */
  return {
    name: PLUGIN_NAME,

    extendsPage(page: Page, app: App): void {
      injectMeta(page, app, options)
    },

    /** 首次构建（build / dev 启动）后批量生成图片 */
    onInitialized(app: App): Promise<void> {
      return generateAll(app, options, getFonts)
    },

    /**
     * dev 模式下页面增删改的即时响应（watcher 触发）：
     * - create / update：仅重新处理该页（缓存指纹未变则直接复用）；
     * - delete：清理对应的输出文件与缓存条目。
     */
    async onPageUpdated(
      app: App,
      type: 'create' | 'update' | 'delete',
      newPage: Page | null,
      oldPage: Page | null,
    ): Promise<void> {
      if (type === 'delete' && oldPage) {
        await cleanupPage(app, options, oldPage)
        return
      }
      if ((type === 'create' || type === 'update') && newPage) {
        await regeneratePage(app, options, newPage, getFonts)
      }
    },
  }
}

export default ogimagePlugin

/* ------------------------------------------------------------------ *
 * 页面目标解析
 * ------------------------------------------------------------------ */

/** slug 字符白名单（含连字符下划线），其余字符一律替换为连字符 */
const SLUG_SAFE = /[^a-zA-Z0-9_-]+/g

/** 由页面相对路径生成输出文件名 slug，中文路径折叠为 'og'，唯一性由短哈希保证 */
function slugify(filePathRelative: string): string {
  const base = filePathRelative.replace(/\.[^.]+$/, '')
  const slug = base.split(/[/\\]/).join('-').replace(SLUG_SAFE, '-').replace(/^-+|-+$/g, '')
  return slug || 'og'
}

/** 格式化日期：支持 Date / 'YYYY-MM-DD' 等常见写法，非法输入返回空串 */
function formatDate(input: unknown): string {
  if (input instanceof Date && !Number.isNaN(input.getTime())) {
    return input.toISOString().slice(0, 10)
  }
  if (typeof input === 'string' && input.trim()) {
    const d = new Date(input)
    return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10)
  }
  return ''
}

/** 解析 frontmatter ogimage 字段：false=禁用；对象=单页覆盖；其它=忽略 */
function parseOverrides(value: unknown): {
  disabled: boolean
  overrides: OgimageFrontmatterOverrides
} {
  if (value === false) return { disabled: true, overrides: {} }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const o = value as Record<string, unknown>
    return {
      disabled: false,
      overrides: {
        backgroundColor: typeof o.backgroundColor === 'string' ? o.backgroundColor : undefined,
        background: typeof o.background === 'string' ? o.background : undefined,
        foreground: typeof o.foreground === 'string' ? o.foreground : undefined,
        accent: typeof o.accent === 'string' ? o.accent : undefined,
        maxTitleLines:
          typeof o.maxTitleLines === 'number' && o.maxTitleLines > 0
            ? Math.floor(o.maxTitleLines)
            : undefined,
      },
    }
  }
  return { disabled: false, overrides: {} }
}

/**
 * 解析单个页面的 OG 图目标：
 * - frontmatter ogimage: false      -> 'disabled'（单页禁用）
 * - frontmatter 已提供 image        -> 'userimage'（跳过生成，直接引用）
 * - 缺少 title 且无 image           -> 'no-title'（无法生成，输出中文警告）
 * - 无源文件的虚拟页面（如 404）    -> 'skip'
 * - 其余                            -> 'generate'（确定性文件名 + 绝对 HTTPS URL）
 */
function resolvePageTarget(page: Page, app: App, options: ResolvedOptions): PageTarget {
  const fm = page.frontmatter as Record<string, unknown>
  const title = String(fm.title ?? page.title ?? '').trim()
  const description = typeof fm.description === 'string' ? fm.description.trim() : ''
  const author = typeof fm.author === 'string' ? fm.author.trim() : ''
  // frontmatter date 优先，缺省回退到页面解析出的日期（'yyyy-MM-dd'）
  const date = formatDate(fm.date) || (page.date ? String(page.date) : '')
  const fmImage = typeof fm.image === 'string' ? fm.image.trim() : ''
  const base = app.siteData.base || '/'
  const { disabled, overrides } = parseOverrides(fm.ogimage)

  // 单页禁用：不生成也不注入
  if (disabled) {
    return {
      kind: 'disabled',
      filename: '',
      url: '',
      title,
      description,
      author,
      date,
      backgroundColor: options.backgroundColor,
      background: options.background,
      foreground: options.foreground,
      accent: options.accent,
      maxTitleLines: options.maxTitleLines,
    }
  }

  // 虚拟页面（无对应 markdown 源文件）：不生成也不注入
  if (!page.filePathRelative) {
    return {
      kind: 'skip',
      filename: '',
      url: '',
      title,
      description,
      author,
      date,
      backgroundColor: options.backgroundColor,
      background: options.background,
      foreground: options.foreground,
      accent: options.accent,
      maxTitleLines: options.maxTitleLines,
    }
  }

  // frontmatter 已提供 image：跳过生成；相对路径按站点根目录解析
  if (fmImage) {
    const url = /^https?:\/\//i.test(fmImage)
      ? fmImage
      : options.hostname
        ? joinURL(options.hostname, base, fmImage)
        : joinURL(base, fmImage)
    return {
      kind: 'userimage',
      filename: '',
      url,
      title,
      description,
      author,
      date,
      backgroundColor: options.backgroundColor,
      background: options.background,
      foreground: options.foreground,
      accent: options.accent,
      maxTitleLines: options.maxTitleLines,
    }
  }

  // 缺少标题：无法生成（在 generateAll 中输出中文警告）
  if (!title) {
    return {
      kind: 'no-title',
      filename: '',
      url: '',
      title: '',
      description,
      author,
      date,
      backgroundColor: options.backgroundColor,
      background: options.background,
      foreground: options.foreground,
      accent: options.accent,
      maxTitleLines: options.maxTitleLines,
    }
  }

  // 确定性输出文件名：路径 slug + 路径短哈希，避免长路径与重名冲突
  const ext = options.format === 'jpeg' ? 'jpg' : 'png'
  const filename = `${slugify(page.filePathRelative)}-${shortHash(page.filePathRelative)}.${ext}`
  const url = options.hostname
    ? joinURL(options.hostname, base, options.outputDir, filename)
    : joinURL(base, options.outputDir, filename)

  return {
    kind: 'generate',
    filename,
    url,
    title,
    description,
    author,
    date,
    backgroundColor: overrides.backgroundColor ?? options.backgroundColor,
    background: overrides.background ?? options.background,
    foreground: overrides.foreground ?? options.foreground,
    accent: overrides.accent ?? options.accent,
    maxTitleLines: overrides.maxTitleLines ?? options.maxTitleLines,
  }
}

/* ------------------------------------------------------------------ *
 * <head> 注入
 * ------------------------------------------------------------------ */

/** 检查 head 中是否已存在指定 property/name 的 meta 标签（用于防重复注入） */
function hasMeta(head: HeadConfig[], attr: 'property' | 'name', key: string): boolean {
  return head.some((tag) => tag[0] === 'meta' && tag[1]?.[attr] === key)
}

/**
 * 向页面注入 og:image 与 twitter:image（以及尺寸 / alt / twitter:card 辅助标签）。
 * 标签写入 page.frontmatter.head；URL 基于站点 base 与 hostname 补全为绝对 HTTPS 路径。
 *
 * 开启 injectBasicMeta 时，同时补齐 og:title / og:type / og:url / og:description
 * 与 twitter:title / twitter:description（仅在站点尚未配置对应标签时注入），
 * 使页面无需额外 SEO 插件即可满足社交平台分享的完整要求。
 */
function injectMeta(page: Page, app: App, options: ResolvedOptions): void {
  const target = resolvePageTarget(page, app, options)
  if (target.kind !== 'generate' && target.kind !== 'userimage') return
  if (!target.url) return

  const fm = page.frontmatter as PageFrontmatter
  const base = app.siteData.base || '/'

  // 幂等：先移除此前注入的同类标签，避免 dev 热更时重复
  const managedProps = ['og:image', 'og:image:width', 'og:image:height', 'og:image:alt']
  const isManaged = (tag: HeadConfig): boolean =>
    tag[0] === 'meta' &&
    (managedProps.includes(String(tag[1]?.property)) || tag[1]?.name === 'twitter:image')

  const head: HeadConfig[] = (fm.head ?? []).filter((tag) => !isManaged(tag))
  head.push(
    ['meta', { property: 'og:image', content: target.url }],
    ['meta', { name: 'twitter:image', content: target.url }],
    ['meta', { property: 'og:image:width', content: String(options.width) }],
    ['meta', { property: 'og:image:height', content: String(options.height) }],
  )
  if (target.title) {
    head.push(['meta', { property: 'og:image:alt', content: target.title }])
  }
  // twitter:card 仅在页面未自行配置时补充
  const hasCard = head.some((tag) => tag[0] === 'meta' && tag[1]?.name === 'twitter:card')
  if (!hasCard) {
    head.push(['meta', { name: 'twitter:card', content: 'summary_large_image' }])
  }

  // 基础 OG 标签（injectBasicMeta: true 时），仅补缺不覆盖
  if (options.injectBasicMeta && target.title) {
    const pageUrl = options.hostname
      ? joinURL(options.hostname, base, page.path)
      : joinURL(base, page.path)
    const description = target.description || app.siteData.description || ''
    if (!hasMeta(head, 'property', 'og:title')) {
      head.push(['meta', { property: 'og:title', content: target.title }])
    }
    if (!hasMeta(head, 'property', 'og:type')) {
      head.push(['meta', { property: 'og:type', content: 'article' }])
    }
    if (!hasMeta(head, 'property', 'og:url')) {
      head.push(['meta', { property: 'og:url', content: pageUrl }])
    }
    if (!hasMeta(head, 'property', 'og:description') && description) {
      head.push(['meta', { property: 'og:description', content: description }])
    }
    if (!hasMeta(head, 'name', 'twitter:title')) {
      head.push(['meta', { name: 'twitter:title', content: target.title }])
    }
    if (!hasMeta(head, 'name', 'twitter:description') && description) {
      head.push(['meta', { name: 'twitter:description', content: description }])
    }
  }

  fm.head = head
}

/* ------------------------------------------------------------------ *
 * 渲染运行时（字体 / Logo / 指纹 / 路径）
 * ------------------------------------------------------------------ */

/** 单次生成所需的公共资源 */
interface Runtime {
  fonts: SatoriFont[]
  logo: string
  siteName: string
  optionsDigest: string
  outputAbs: string
  cacheFile: string
}

/** 组装运行时资源；字体加载失败返回 null 并打印中文错误 */
async function createRuntime(
  app: App,
  options: ResolvedOptions,
  getFonts: (app: App) => Promise<SatoriFont[]>,
): Promise<Runtime | null> {
  const outputAbs = path.isAbsolute(options.outputDir)
    ? options.outputDir
    : path.join(app.dir.public(), options.outputDir)
  const cacheDir = path.join(app.dir.cache(), 'plugin-ogimage')
  const cacheFile = path.join(cacheDir, 'cache.json')

  // satori 必须显式提供字体；失败时 loadFonts 内部已打印中文警告
  const fonts = await getFonts(app)
  if (fonts.length === 0) {
    console.error(`${LOG} ❌ 无可用字体，本次跳过 OG 图生成`)
    return null
  }

  const logo = await resolveLogo(options.logo)
  const siteName = options.siteName || app.siteData.title || ''
  const fontDigestValue = await computeFontDigest(options)

  // 配置指纹：影响画面的全部配置 + 模板源码 + logo 数据 + 字体指纹，
  // 任一变化即整体失效，保证缓存产物与配置始终一致
  const optionsDigest = shortHash(
    JSON.stringify({
      width: options.width,
      height: options.height,
      backgroundColor: options.backgroundColor,
      background: options.background,
      foreground: options.foreground,
      accent: options.accent,
      preset: options.preset,
      fontFamily: options.fontFamily,
      fontSize: options.fontSize,
      format: options.format,
      quality: options.quality,
      siteName,
      template: options.template ? sha1(String(options.template)) : 'default',
      logo: logo ? sha1(logo) : '',
      font: fontDigestValue,
    }),
  )

  return { fonts, logo, siteName, optionsDigest, outputAbs, cacheFile }
}

/** 计算页面缓存指纹：内容字段 + 单页覆盖 + 全局配置指纹 */
function computeHash(target: PageTarget, optionsDigest: string): string {
  return sha1(
    JSON.stringify([
      target.title,
      target.description,
      target.author,
      target.date,
      target.backgroundColor,
      target.background,
      target.foreground,
      target.accent,
      target.maxTitleLines,
      optionsDigest,
    ]),
  )
}

/** 由页面目标构造模板上下文 */
function buildContext(target: PageTarget, runtime: Runtime, options: ResolvedOptions): TemplateContext {
  return {
    title: target.title,
    description: target.description,
    author: target.author,
    date: target.date,
    siteName: runtime.siteName,
    logo: runtime.logo,
    width: options.width,
    height: options.height,
    backgroundColor: target.backgroundColor,
    background: target.background,
    foreground: target.foreground,
    accent: target.accent,
    preset: options.preset,
    fontFamily: options.fontFamily,
    fontSize: options.fontSize,
    maxTitleLines: target.maxTitleLines,
  }
}

/* ------------------------------------------------------------------ *
 * manifest（卡片清单）
 * ------------------------------------------------------------------ */

/** 读取 manifest.json（缺失或损坏时返回空结构） */
function loadManifest(outputAbs: string): OgManifest {
  try {
    const file = path.join(outputAbs, 'manifest.json')
    if (fs.existsSync(file)) {
      return JSON.parse(fs.readFileSync(file, 'utf-8')) as OgManifest
    }
  } catch {
    // 损坏时按空清单处理，随后会被完整重写
  }
  return { generatedAt: '', count: 0, images: [] }
}

/** 由页面与目标构造 manifest 记录 */
function toManifestImage(page: Page, target: PageTarget, options: ResolvedOptions): ManifestImage {
  return {
    path: page.path,
    title: target.title,
    file: target.filename,
    url: target.url,
    width: options.width,
    height: options.height,
  }
}

/** 写入 manifest.json（按页面路径排序） */
async function saveManifest(outputAbs: string, images: ManifestImage[]): Promise<void> {
  const manifest: OgManifest = {
    generatedAt: new Date().toISOString(),
    count: images.length,
    images: [...images].sort((a, b) => a.path.localeCompare(b.path)),
  }
  try {
    await fs.promises.writeFile(
      path.join(outputAbs, 'manifest.json'),
      JSON.stringify(manifest, null, 2),
      'utf-8',
    )
  } catch (err) {
    console.warn(`${YELLOW}${LOG} ⚠️ manifest.json 写入失败：${(err as Error).message}${RESET}`)
  }
}

/** dev 单页更新：增/改一条 manifest 记录并落盘 */
async function upsertManifest(outputAbs: string, entry: ManifestImage): Promise<void> {
  const images = loadManifest(outputAbs).images.filter((img) => img.path !== entry.path)
  images.push(entry)
  await saveManifest(outputAbs, images)
}

/** dev 页面删除：移除一条 manifest 记录并落盘 */
async function removeFromManifest(outputAbs: string, pagePath: string): Promise<void> {
  const images = loadManifest(outputAbs).images
  if (!images.some((img) => img.path === pagePath)) return
  await saveManifest(outputAbs, images.filter((img) => img.path !== pagePath))
}

/* ------------------------------------------------------------------ *
 * 生成 / 清理
 * ------------------------------------------------------------------ */

/**
 * 生成单个页面的 OG 图（缓存命中则跳过）。
 * @returns 'generated' | 'cached' | 'failed'
 */
async function generateOne(
  page: Page,
  target: PageTarget,
  runtime: Runtime,
  options: ResolvedOptions,
  cache: CacheData,
): Promise<'generated' | 'cached' | 'failed'> {
  const key = page.filePathRelative as string
  const hash = computeHash(target, runtime.optionsDigest)
  const outFile = path.join(runtime.outputAbs, target.filename)
  const prev = cache.entries[key]

  // 缓存命中：指纹一致且输出文件仍存在，直接复用
  if (prev && prev.hash === hash && prev.file === target.filename && fs.existsSync(outFile)) {
    return 'cached'
  }

  try {
    const buffer = await renderOGImage(buildContext(target, runtime, options), options, runtime.fonts)
    await fs.promises.writeFile(outFile, buffer)
    cache.entries[key] = { hash, file: target.filename }
    return 'generated'
  } catch (err) {
    console.error(
      `${RED}${LOG} ❌ OG 图生成失败：${page.filePathRelative} — ${(err as Error).message}${RESET}`,
    )
    return 'failed'
  }
}

/** dev 单页变更：仅重处理该页并同步缓存与日志 */
async function regeneratePage(
  app: App,
  options: ResolvedOptions,
  page: Page,
  getFonts: (app: App) => Promise<SatoriFont[]>,
): Promise<void> {
  const target = resolvePageTarget(page, app, options)
  // 禁用 / 虚拟页面 / 已有 image / 缺标题：无需生成；其中禁用与删除图片文件留给 cleanup 逻辑
  if (target.kind !== 'generate') return

  const runtime = await createRuntime(app, options, getFonts)
  if (!runtime) return

  const cache: CacheData = options.cache
    ? loadCache(runtime.cacheFile)
    : { version: CACHE_VERSION, entries: {} }

  const status = await generateOne(page, target, runtime, options, cache)
  if (status === 'generated') {
    if (options.cache) saveCache(runtime.cacheFile, cache)
    if (options.manifest) {
      await upsertManifest(runtime.outputAbs, toManifestImage(page, target, options))
    }
    console.log(`${LOG} ✅ 已更新 OG 分享图：${target.filename}`)
  }
}

/** dev 页面删除：清理对应输出文件与缓存条目 */
async function cleanupPage(
  app: App,
  options: ResolvedOptions,
  oldPage: Page,
): Promise<void> {
  if (!oldPage.filePathRelative) return
  const target = resolvePageTarget(oldPage, app, options)
  if (target.kind !== 'generate' && target.kind !== 'disabled') return

  const outputAbs = path.isAbsolute(options.outputDir)
    ? options.outputDir
    : path.join(app.dir.public(), options.outputDir)
  const cacheFile = path.join(app.dir.cache(), 'plugin-ogimage', 'cache.json')

  // 删除输出文件
  if (target.filename) {
    try {
      await fs.promises.rm(path.join(outputAbs, target.filename), { force: true })
    } catch {
      // 文件本就不存在时忽略
    }
  }

  // 同步 manifest 清单
  if (options.manifest) {
    await removeFromManifest(outputAbs, oldPage.path)
  }

  // 移除缓存条目
  if (options.cache) {
    const cache = loadCache(cacheFile)
    const key = oldPage.filePathRelative
    if (cache.entries[key]) {
      delete cache.entries[key]
      saveCache(cacheFile, cache)
    }
  }
}

/**
 * 遍历全部页面并批量生成 OG 卡片图：
 * 1. 分类：需生成 / 已有 image / 缺标题 / 单页禁用 / 虚拟页面；
 * 2. 缺标题页面输出中文警告与文件路径；
 * 3. 有限并发渲染，缓存指纹一致的页面直接复用；
 * 4. 打印生成数量统计；未配置 hostname 时输出中文提醒。
 */
async function generateAll(
  app: App,
  options: ResolvedOptions,
  getFonts: (app: App) => Promise<SatoriFont[]>,
): Promise<void> {
  const runtime = await createRuntime(app, options, getFonts)
  if (!runtime) return

  const targets: Array<{ page: Page; target: PageTarget }> = []
  const noTitlePages: string[] = []
  let skippedImage = 0
  let disabledCount = 0

  for (const page of app.pages) {
    const target = resolvePageTarget(page, app, options)
    if (target.kind === 'skip') continue
    if (target.kind === 'userimage') {
      skippedImage++
      continue
    }
    if (target.kind === 'disabled') {
      disabledCount++
      continue
    }
    if (target.kind === 'no-title') {
      noTitlePages.push(page.filePathRelative ?? page.path)
      continue
    }
    targets.push({ page, target })
  }

  // 中文警告：title 缺失导致无法生成的页面
  for (const file of noTitlePages) {
    console.warn(`${YELLOW}${LOG} ⚠️ 页面缺少 title，无法生成 OG 分享图：${file}${RESET}`)
  }

  const cache: CacheData = options.cache
    ? loadCache(runtime.cacheFile)
    : { version: CACHE_VERSION, entries: {} }

  fs.mkdirSync(runtime.outputAbs, { recursive: true })

  let generated = 0
  let cachedCount = 0
  let failed = 0
  let cursor = 0
  const manifestImages: ManifestImage[] = []

  // 有限并发：satori 渲染为 CPU 密集，并发数取 CPU 核数（上限 8）
  const concurrency = Math.min(8, Math.max(1, os.availableParallelism?.() ?? 4))
  const worker = async (): Promise<void> => {
    while (cursor < targets.length) {
      const { page, target } = targets[cursor++]
      const status = await generateOne(page, target, runtime, options, cache)
      if (status === 'generated') generated++
      else if (status === 'cached') cachedCount++
      else failed++
      // manifest 记录：成功（含缓存复用）才收录
      if (options.manifest && status !== 'failed') {
        manifestImages.push(toManifestImage(page, target, options))
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, () => worker()))

  // 写回缓存（本次实际处理过的页面集合）
  if (options.cache) saveCache(runtime.cacheFile, cache)

  // 写出卡片清单（画廊页 / 分享预览可消费）
  if (options.manifest) await saveManifest(runtime.outputAbs, manifestImages)

  console.log(
    `${LOG} ✅ OG 分享图处理完成：新生成 ${generated} 张，缓存复用 ${cachedCount} 张，` +
      `跳过 ${skippedImage} 张（frontmatter 已提供 image），禁用 ${disabledCount} 个，` +
      `无标题 ${noTitlePages.length} 个` +
      (failed > 0 ? `，失败 ${failed} 张` : ''),
  )

  // hostname 缺失提醒：社交平台抓取 og:image 需要绝对 HTTPS URL
  if (!options.hostname) {
    console.warn(
      `${YELLOW}${LOG} ⚠️ 未配置 hostname，og:image 将是相对路径；` +
        `社交平台要求绝对 HTTPS 地址，建议在插件选项中配置 hostname${RESET}`,
    )
  }
}
