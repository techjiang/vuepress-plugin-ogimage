/**
 * plugin-ogimage 类型声明
 *
 * VuePress 2 插件：构建时使用 satori 生成 Open Graph 分享卡片图
 */

/**
 * satori 元素节点：与 React 元素同构的普通对象，
 * 可直接传给 satori() 渲染，也可在自定义模板中手工构造。
 */
export interface SatoriNode {
  /** 标签类型，satori 内部仅支持 div / span / img 等有限标签 */
  type: string
  props: {
    /** 内联样式（CSS 属性采用驼峰写法，satori 自带布局引擎解析） */
    style?: Record<string, unknown>
    /** 子节点：文本或嵌套的 SatoriNode */
    children?: SatoriNode | SatoriNode[] | string | Array<string | SatoriNode>
    /** 其它 HTML 属性，例如 img 的 src */
    [key: string]: unknown
  }
}

/** 字号配置：title 必填级别最高，其余可省略 */
export interface FontSizes {
  /** 主标题字号，默认 64 */
  title: number
  /** 摘要字号，默认 26 */
  description: number
  /** 作者 / 日期 / 站点名等元信息字号，默认 24 */
  meta: number
}

/** 传入自定义模板的上下文数据 */
export interface TemplateContext {
  /** 页面标题（已做换行/截断前处理由模板自行决定，原始完整文本） */
  title: string
  /** 页面描述（frontmatter description，缺省为空字符串） */
  description: string
  /** 作者（frontmatter author） */
  author: string
  /** 格式化后的日期，如 2026-12-05 */
  date: string
  /** 站点名（siteName 配置，缺省取站点标题） */
  siteName: string
  /** Logo 的 data URI（本地文件会被读取为 base64），未配置为空字符串 */
  logo: string
  width: number
  height: number
  /** 画布背景色 */
  backgroundColor: string
  /** 完整 CSS 背景（支持渐变，空串表示纯色） */
  background: string
  /** 画布前景色（文字颜色） */
  foreground: string
  /** 强调色（装饰线 / 光斑 / 标签胶囊） */
  accent: string
  /** 风格预设 */
  preset: Preset
  /** 字体族（与 fonts 配置中注册的字体名对应） */
  fontFamily: string[]
  /** 字号 */
  fontSize: FontSizes
  /** 标题最大行数（超过则截断加省略号） */
  maxTitleLines: number
}

/**
 * 自定义 JSX 模板函数。
 * 在 .vuepress/config.ts（支持 JSX / h() / 纯对象）中返回 satori 兼容元素：
 *
 *   template: (ctx) => ({ type: 'div', props: { style: {...}, children: [...] } })
 */
export type Template = (ctx: TemplateContext) => SatoriNode | Promise<SatoriNode>

/** 传入 satori 的字体描述 */
export interface FontItem {
  /** 字体族名称，需与 fontFamily 配置对应 */
  name?: string
  /** 字体二进制数据（与 path 二选一） */
  data?: Buffer | ArrayBuffer
  /** 字体文件路径（本地 .ttf / .otf / .woff / .woff2） */
  path?: string
  /** 字重，默认 400 */
  weight?: number
  /** 样式，默认 normal */
  style?: 'normal' | 'italic'
}

/** 插件完整选项（所有字段均可省略，使用默认值） */
export interface OgimageOptions {
  /** 卡片宽度，默认 1200 */
  width?: number
  /** 卡片高度，默认 630 */
  height?: number
  /** 自定义模板函数，默认使用内置模板 */
  template?: Template
  /** 背景色，默认 '#0f172a' */
  backgroundColor?: string
  /** 前景色（文字颜色），默认 '#ffffff' */
  foreground?: string
  /** 字体族，默认 ['Noto Sans SC', 'sans-serif'] */
  fontFamily?: string[]
  /** 字号，可传主标题数字或分项对象，默认标题 64 */
  fontSize?: number | Partial<FontSizes>
  /** 站点 Logo（URL 或本地路径），渲染在卡片顶部 */
  logo?: string
  /** 站点名，缺省取 app.siteData.title */
  siteName?: string
  /** 输出目录：public 目录下的相对子目录或绝对路径，默认 'ogimage' */
  outputDir?: string
  /** 输出格式：'png'（默认）或 'jpeg' */
  format?: 'png' | 'jpeg'
  /** JPEG 质量 0-100，默认 90（仅 format 为 jpeg 时生效） */
  quality?: number
  /**
   * 站点主机名（用于把 og:image 补全为绝对 HTTPS 路径），
   * 例如 'www.asoe.cn' 或 'https://www.asoe.cn'，协议会被强制归一化为 https
   */
  hostname?: string
  /** 自定义字体列表（satori 不读系统字体，中文站点必须提供中文字体） */
  fonts?: FontItem[]
  /** 单个字体文件路径的便捷写法（与 fonts 二选一） */
  fontPath?: string
  /** 标题最大行数，超过截断加省略号，默认 3 */
  maxTitleLines?: number
  /** 是否启用增量构建缓存，默认 true */
  cache?: boolean
  /**
   * 风格预设：'modern'（默认，渐变光斑 + 强调色）或 'minimal'（纯色极简）
   */
  preset?: Preset
  /**
   * 完整 CSS 背景（支持 linear-gradient / radial-gradient 等渐变写法），
   * 设置后优先于 backgroundColor
   */
  background?: string
  /** 强调色：装饰线 / 光斑 / 作者标签胶囊，默认 '#38bdf8' */
  accent?: string
  /**
   * 是否生成卡片清单 manifest.json（输出目录下），
   * 包含每个页面的卡片图地址与标题，可用于搭建 OG 画廊页 / 分享预览
   */
  manifest?: boolean
  /**
   * 是否同时注入基础 OG 标签：og:title / og:type / og:url / og:description
   * 与 twitter:title / twitter:description（仅在不与已有标签冲突时注入）。
   * 默认 false；若站点已使用专门的 SEO 插件请保持关闭以避免重复注入
   */
  injectBasicMeta?: boolean
}

/** 解析默认值后的完整配置 */
export interface ResolvedOptions {
  width: number
  height: number
  template: Template | null
  backgroundColor: string
  foreground: string
  fontFamily: string[]
  fontSize: FontSizes
  logo: string
  siteName: string
  outputDir: string
  format: 'png' | 'jpeg'
  quality: number
  hostname: string
  fonts: FontItem[]
  fontPath: string
  maxTitleLines: number
  cache: boolean
  /** 是否生成卡片清单 manifest.json */
  manifest: boolean
  /** 是否注入基础 OG 标签 */
  injectBasicMeta: boolean
  /** 风格预设 */
  preset: Preset
  /** 完整 CSS 背景（空串表示使用 backgroundColor 纯色） */
  background: string
  /** 强调色 */
  accent: string
}

/** 传给 satori 的字体结构 */
export interface SatoriFont {
  name: string
  data: Buffer | ArrayBuffer
  weight: number
  style: 'normal' | 'italic'
}

/** 风格预设：modern=渐变光斑+强调色设计感；minimal=纯色极简 */
export type Preset = 'modern' | 'minimal'

/** frontmatter ogimage 字段允许的单页覆盖项（ogimage: false 表示禁用该页生成与注入） */
export interface OgimageFrontmatterOverrides {
  /** 覆盖背景色（纯色） */
  backgroundColor?: string
  /** 覆盖完整 CSS 背景，支持渐变（如 linear-gradient(...)），优先于 backgroundColor */
  background?: string
  /** 覆盖前景色 */
  foreground?: string
  /** 覆盖强调色（装饰线 / 光斑 / 标签胶囊） */
  accent?: string
  /** 覆盖标题最大行数 */
  maxTitleLines?: number
}

/** 单个页面的 OG 图生成目标 */
export interface PageTarget {
  /**
   * generate=需要生成；userimage=frontmatter 已提供 image；
   * no-title=缺标题；disabled=frontmatter ogimage:false 禁用；
   * skip=虚拟页面（无源文件）
   */
  kind: 'generate' | 'userimage' | 'no-title' | 'disabled' | 'skip'
  /** 输出文件名（含扩展名），仅 generate 时有效 */
  filename: string
  /** og:image 最终 URL（userimage / generate 都有，其余为空） */
  url: string
  /** 用于渲染的标题（缺失时为空字符串） */
  title: string
  description: string
  author: string
  date: string
  /** 单页覆盖后的最终背景色（纯色） */
  backgroundColor: string
  /** 单页覆盖后的完整 CSS 背景（空串表示纯色） */
  background: string
  /** 单页覆盖后的最终前景色 */
  foreground: string
  /** 单页覆盖后的强调色 */
  accent: string
  /** 单页覆盖后的标题最大行数 */
  maxTitleLines: number
}

/** 增量缓存条目 */
export interface CacheEntry {
  /** 内容 + 配置指纹，一致即认为无需重新生成 */
  hash: string
  /** 已生成的输出文件名 */
  file: string
}

/** 增量缓存文件结构 */
export interface CacheData {
  /** 缓存结构版本，结构变更时整体失效 */
  version: number
  /** key = 页面 filePathRelative */
  entries: Record<string, CacheEntry>
}

/** manifest.json 中单张卡片图的信息 */
export interface ManifestImage {
  /** 页面路由路径，如 /posts/hello.html */
  path: string
  /** 页面标题 */
  title: string
  /** 输出文件名 */
  file: string
  /** 卡片图完整 URL（配置了 hostname 时为绝对 HTTPS 地址） */
  url: string
  width: number
  height: number
}

/** manifest.json 结构（输出目录下的卡片图清单） */
export interface OgManifest {
  /** 生成时间（ISO 字符串） */
  generatedAt: string
  count: number
  images: ManifestImage[]
}
