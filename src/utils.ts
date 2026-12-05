/**
 * 通用工具函数：URL 拼接、文本换行/截断、字体与 Logo 加载、指纹计算
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import type { FontItem, FontSizes, OgimageOptions, ResolvedOptions, SatoriFont } from './types.js'

/**
 * 拼接 URL 片段，自动处理各段首尾斜杠：
 * joinURL('https://a.cn', '/blog/', 'ogimage', 'x.png')
 *   -> 'https://a.cn/blog/ogimage/x.png'
 *
 * 首段仅去掉尾部斜杠（保留协议头 https:// 的双斜杠），
 * 其余段首尾斜杠全部去除，不会破坏协议头。
 */
export function joinURL(...parts: string[]): string {
  const segments = parts.filter((p) => p !== '')
  if (segments.length === 0) return ''
  const first = segments[0].replace(/\/+$/, '')
  const rest = segments
    .slice(1)
    .map((p) => p.replace(/^\/+|\/+$/g, ''))
    .filter((p) => p !== '')
  return [first, ...rest].join('/')
}

/**
 * 归一化站点主机名：补协议、强制 https、去尾部斜杠
 * 'www.asoe.cn'      -> 'https://www.asoe.cn'
 * 'http://a.cn'      -> 'https://a.cn'（需求要求绝对 HTTPS 路径）
 * 'https://a.cn/'    -> 'https://a.cn'
 */
export function normalizeHostname(hostname: string): string {
  let host = hostname.trim()
  if (!/^https?:\/\//i.test(host)) host = `https://${host}`
  if (host.startsWith('http://')) {
    console.warn('[plugin-ogimage] ⚠️ hostname 为 http 协议，已自动升级为 https（og:image 必须是绝对 HTTPS 路径）')
    host = host.replace(/^http:\/\//i, 'https://')
  }
  return host.replace(/\/+$/, '')
}

/** 计算 8 位短哈希，用于输出文件名防重与缓存指纹 */
export function shortHash(input: string, length = 8): string {
  return crypto.createHash('sha1').update(input).digest('hex').slice(0, length)
}

/** 计算完整 sha1 指纹（增量缓存使用） */
export function sha1(input: string): string {
  return crypto.createHash('sha1').update(input).digest('hex')
}

/* ------------------------------------------------------------------ *
 * 文本换行 / 截断
 * ------------------------------------------------------------------ */

/** CJK（中日韩全角）字符宽度按 1 个字宽估算，其余按 0.55 个字宽估算 */
function isFullWidth(ch: string): boolean {
  const code = ch.codePointAt(0) ?? 0
  return (
    (code >= 0x2e80 && code <= 0x9fff) || // 中日韩部首与统一表意文字
    (code >= 0xf900 && code <= 0xfaff) || // CJK 兼容表意文字
    (code >= 0xff00 && code <= 0xffef) || // 全角标点与全角字符
    (code >= 0x3000 && code <= 0x303f) // CJK 标点
  )
}

/**
 * 按估算宽度把文本折行；超出 maxLines 时在行尾追加省略号。
 * 这是 satori lineClamp 之外的手动兜底，保证标题不溢出画布。
 *
 * @param text      原始文本（\n 会先替换为空格）
 * @param fontSize  字号
 * @param maxWidth  可用宽度（像素）
 * @param maxLines  最大行数
 */
export function wrapText(text: string, fontSize: number, maxWidth: number, maxLines: number): string[] {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim()
  if (!clean) return []

  const lines: string[] = []
  let line = ''
  let width = 0
  const ellipsis = '…'
  const ellipsisWidth = fontSize * 0.55

  for (const ch of clean) {
    const w = isFullWidth(ch) ? fontSize : fontSize * 0.55
    const isLastLine = lines.length === maxLines - 1
    // 最后一行需要预留省略号宽度
    const budget = isLastLine ? maxWidth - ellipsisWidth : maxWidth
    if (width + w > budget && line !== '') {
      // 当前行已满
      if (isLastLine) {
        // 已是最后一行：截断并加省略号
        return [...lines, `${line}${ellipsis}`]
      }
      lines.push(line)
      line = ''
      width = 0
    }
    line += ch
    width += w
  }
  if (line !== '') lines.push(line)
  return lines.length > maxLines ? [...lines.slice(0, maxLines - 1), ellipsis] : lines
}

/** 折行结果重新合并为带换行的字符串（satori 中 whiteSpace: 'pre-wrap' 可直接使用） */
export function joinLines(lines: string[]): string {
  return lines.join('\n')
}

/* ------------------------------------------------------------------ *
 * 配置解析
 * ------------------------------------------------------------------ */

/** 字号默认值 */
const DEFAULT_FONT_SIZE: FontSizes = { title: 64, description: 26, meta: 24 }

/** 解析 fontSize 配置：number 视为标题字号，对象按项合并 */
export function resolveFontSize(input: number | Partial<FontSizes> | undefined): FontSizes {
  if (typeof input === 'number') return { ...DEFAULT_FONT_SIZE, title: input }
  if (input && typeof input === 'object') return { ...DEFAULT_FONT_SIZE, ...input }
  return { ...DEFAULT_FONT_SIZE }
}

/** 合并用户配置与默认值，得到完整运行时配置 */
export function resolveOptions(userOptions: OgimageOptions = {}): ResolvedOptions {
  return {
    width: userOptions.width ?? 1200,
    height: userOptions.height ?? 630,
    template: userOptions.template ?? null,
    backgroundColor: userOptions.backgroundColor ?? '#0f172a',
    foreground: userOptions.foreground ?? '#ffffff',
    fontFamily: userOptions.fontFamily ?? ['Noto Sans SC', 'sans-serif'],
    fontSize: resolveFontSize(userOptions.fontSize),
    logo: userOptions.logo ?? '',
    siteName: userOptions.siteName ?? '',
    outputDir: userOptions.outputDir ?? 'ogimage',
    format: userOptions.format ?? 'png',
    quality: Math.min(100, Math.max(0, userOptions.quality ?? 90)),
    hostname: userOptions.hostname ? normalizeHostname(userOptions.hostname) : '',
    fonts: userOptions.fonts ?? [],
    fontPath: userOptions.fontPath ?? '',
    maxTitleLines: userOptions.maxTitleLines ?? 3,
    cache: userOptions.cache ?? true,
    manifest: userOptions.manifest ?? false,
    injectBasicMeta: userOptions.injectBasicMeta ?? false,
    preset: userOptions.preset ?? 'modern',
    background: userOptions.background ?? '',
    accent: userOptions.accent ?? '#38bdf8',
  }
}

/* ------------------------------------------------------------------ *
 * Logo 加载
 * ------------------------------------------------------------------ */

/**
 * 把 logo 配置转为 satori 可用的 data URI：
 * - 本地路径：读取文件并 base64 编码（按扩展名推断 MIME）
 * - http(s) URL：构建时抓取一次并编码
 * - data: URI：原样返回
 * 加载失败返回空字符串（模板侧跳过 logo 渲染）
 */
export async function resolveLogo(logo: string): Promise<string> {
  if (!logo) return ''
  try {
    if (logo.startsWith('data:')) return logo
    let buf: Buffer
    if (/^https?:\/\//i.test(logo)) {
      const res = await fetch(logo)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      buf = Buffer.from(await res.arrayBuffer())
    } else {
      buf = await fs.promises.readFile(logo)
    }
    const ext = path.extname(logo).toLowerCase().replace('.', '')
    const mime = ext === 'svg' ? 'image/svg+xml' : `image/${ext || 'png'}`
    return `data:${mime};base64,${buf.toString('base64')}`
  } catch (err) {
    console.warn(`[plugin-ogimage] ⚠️ Logo 加载失败（已跳过 logo 渲染）：${logo} — ${(err as Error).message}`)
    return ''
  }
}

/* ------------------------------------------------------------------ *
 * 字体加载（satori 不读系统字体，必须显式提供字体文件）
 * ------------------------------------------------------------------ */

/** 未配置字体时按顺序尝试的默认字体（思源黑体简体中文，OTF） */
const DEFAULT_FONT_URLS = [
  'https://cdn.jsdelivr.net/gh/googlefonts/noto-cjk@main/Sans/OTF/SimplifiedChinese/NotoSansCJKsc-Regular.otf',
  'https://raw.githubusercontent.com/googlefonts/noto-cjk/main/Sans/OTF/SimplifiedChinese/NotoSansCJKsc-Regular.otf',
]

/**
 * 汇总最终传给 satori 的字体列表，优先级：
 * 1. options.fonts（自定义字体列表）
 * 2. options.fontPath（单字体文件便捷写法）
 * 3. 默认字体：下载 Noto Sans SC 并缓存到 VuePress 缓存目录
 * 全部失败返回 []，上层会打印中文警告并跳过生成。
 */
export async function loadFonts(
  options: ResolvedOptions,
  cacheDir: string,
): Promise<SatoriFont[]> {
  const fonts: SatoriFont[] = []
  const fallbackName = options.fontFamily[0] || 'sans-serif'

  for (const item of options.fonts) {
    if (item.data) {
      fonts.push({
        name: item.name ?? fallbackName,
        data: item.data,
        weight: item.weight ?? 400,
        style: item.style ?? 'normal',
      })
    } else if (item.path) {
      fonts.push({
        name: item.name ?? fallbackName,
        data: await fs.promises.readFile(item.path),
        weight: item.weight ?? 400,
        style: item.style ?? 'normal',
      })
    }
  }
  if (fonts.length > 0) return fonts

  if (options.fontPath) {
    fonts.push({
      name: fallbackName,
      data: await fs.promises.readFile(options.fontPath),
      weight: 400,
      style: 'normal',
    })
    return fonts
  }

  // 未配置任何字体：尝试下载默认字体并缓存
  const cacheFile = path.join(cacheDir, 'NotoSansCJKsc-Regular.otf')
  try {
    if (fs.existsSync(cacheFile)) {
      fonts.push({ name: fallbackName, data: fs.readFileSync(cacheFile), weight: 400, style: 'normal' })
      return fonts
    }
    let data: Buffer | null = null
    for (const url of DEFAULT_FONT_URLS) {
      try {
        const res = await fetch(url)
        if (!res.ok) continue
        data = Buffer.from(await res.arrayBuffer())
        break
      } catch {
        // 尝试下一个镜像地址
      }
    }
    if (!data) throw new Error('所有默认字体下载地址均不可达')
    fs.mkdirSync(cacheDir, { recursive: true })
    fs.writeFileSync(cacheFile, data)
    fonts.push({ name: fallbackName, data, weight: 400, style: 'normal' })
  } catch (err) {
    console.warn(
      `[plugin-ogimage] ⚠️ 未能加载字体：${(err as Error).message}` +
        '\n[plugin-ogimage]    satori 渲染必须显式提供字体文件（不读取系统字体），' +
        '请在插件选项中通过 fonts / fontPath 指定本地字体。',
    )
  }
  return fonts
}

/** 是否已注册字体（用于判断能否渲染） */
export function hasFonts(fonts: SatoriFont[]): boolean {
  return fonts.length > 0
}

/**
 * 计算字体配置指纹，用于增量缓存：
 * - 带 data 的字体：对二进制内容取 sha1；
 * - 带 path 的字体：路径 + 文件大小 + 修改时间；
 * - 未配置任何字体（走默认下载）：使用固定标记，默认字体内容本身不参与指纹。
 * 任一字体变化都会让全部页面缓存失效，保证产物与字体一致。
 */
export async function computeFontDigest(options: ResolvedOptions): Promise<string> {
  const parts: string[] = []
  for (const item of options.fonts) {
    if (item.data) {
      const buf = Buffer.isBuffer(item.data) ? item.data : Buffer.from(item.data)
      parts.push(`data:${sha1(buf.toString('base64'))}`)
    } else if (item.path) {
      parts.push(await statFingerprint(item.path))
    }
  }
  if (options.fontPath) parts.push(await statFingerprint(options.fontPath))
  if (parts.length === 0) parts.push('default-font')
  return shortHash(parts.join('|'), 16)
}

/** 文件指纹：路径 + 大小 + 修改时间；文件不存在时标记 missing */
async function statFingerprint(file: string): Promise<string> {
  try {
    const st = await fs.promises.stat(file)
    return `path:${file}:${st.size}:${st.mtimeMs}`
  } catch {
    return `path:${file}:missing`
  }
}
