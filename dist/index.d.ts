import { Plugin } from '@vuepress/core';

/**
 * plugin-ogimage 类型声明
 *
 * VuePress 2 插件：构建时使用 satori 生成 Open Graph 分享卡片图
 */
/**
 * satori 元素节点：与 React 元素同构的普通对象，
 * 可直接传给 satori() 渲染，也可在自定义模板中手工构造。
 */
interface SatoriNode {
    /** 标签类型，satori 内部仅支持 div / span / img 等有限标签 */
    type: string;
    props: {
        /** 内联样式（CSS 属性采用驼峰写法，satori 自带布局引擎解析） */
        style?: Record<string, unknown>;
        /** 子节点：文本或嵌套的 SatoriNode */
        children?: SatoriNode | SatoriNode[] | string | Array<string | SatoriNode>;
        /** 其它 HTML 属性，例如 img 的 src */
        [key: string]: unknown;
    };
}
/** 字号配置：title 必填级别最高，其余可省略 */
interface FontSizes {
    /** 主标题字号，默认 64 */
    title: number;
    /** 摘要字号，默认 26 */
    description: number;
    /** 作者 / 日期 / 站点名等元信息字号，默认 24 */
    meta: number;
}
/** 传入自定义模板的上下文数据 */
interface TemplateContext {
    /** 页面标题（已做换行/截断前处理由模板自行决定，原始完整文本） */
    title: string;
    /** 页面描述（frontmatter description，缺省为空字符串） */
    description: string;
    /** 作者（frontmatter author） */
    author: string;
    /** 格式化后的日期，如 2026-12-05 */
    date: string;
    /** 站点名（siteName 配置，缺省取站点标题） */
    siteName: string;
    /** Logo 的 data URI（本地文件会被读取为 base64），未配置为空字符串 */
    logo: string;
    width: number;
    height: number;
    /** 画布背景色 */
    backgroundColor: string;
    /** 完整 CSS 背景（支持渐变，空串表示纯色） */
    background: string;
    /** 画布前景色（文字颜色） */
    foreground: string;
    /** 强调色（装饰线 / 光斑 / 标签胶囊） */
    accent: string;
    /** 风格预设 */
    preset: Preset;
    /** 字体族（与 fonts 配置中注册的字体名对应） */
    fontFamily: string[];
    /** 字号 */
    fontSize: FontSizes;
    /** 标题最大行数（超过则截断加省略号） */
    maxTitleLines: number;
}
/**
 * 自定义 JSX 模板函数。
 * 在 .vuepress/config.ts（支持 JSX / h() / 纯对象）中返回 satori 兼容元素：
 *
 *   template: (ctx) => ({ type: 'div', props: { style: {...}, children: [...] } })
 */
type Template = (ctx: TemplateContext) => SatoriNode | Promise<SatoriNode>;
/** 传入 satori 的字体描述 */
interface FontItem {
    /** 字体族名称，需与 fontFamily 配置对应 */
    name?: string;
    /** 字体二进制数据（与 path 二选一） */
    data?: Buffer | ArrayBuffer;
    /** 字体文件路径（本地 .ttf / .otf / .woff / .woff2） */
    path?: string;
    /** 字重，默认 400 */
    weight?: number;
    /** 样式，默认 normal */
    style?: 'normal' | 'italic';
}
/** 插件完整选项（所有字段均可省略，使用默认值） */
interface OgimageOptions {
    /** 卡片宽度，默认 1200 */
    width?: number;
    /** 卡片高度，默认 630 */
    height?: number;
    /** 自定义模板函数，默认使用内置模板 */
    template?: Template;
    /** 背景色，默认 '#0f172a' */
    backgroundColor?: string;
    /** 前景色（文字颜色），默认 '#ffffff' */
    foreground?: string;
    /** 字体族，默认 ['Noto Sans SC', 'sans-serif'] */
    fontFamily?: string[];
    /** 字号，可传主标题数字或分项对象，默认标题 64 */
    fontSize?: number | Partial<FontSizes>;
    /** 站点 Logo（URL 或本地路径），渲染在卡片顶部 */
    logo?: string;
    /** 站点名，缺省取 app.siteData.title */
    siteName?: string;
    /** 输出目录：public 目录下的相对子目录或绝对路径，默认 'ogimage' */
    outputDir?: string;
    /** 输出格式：'png'（默认）或 'jpeg' */
    format?: 'png' | 'jpeg';
    /** JPEG 质量 0-100，默认 90（仅 format 为 jpeg 时生效） */
    quality?: number;
    /**
     * 站点主机名（用于把 og:image 补全为绝对 HTTPS 路径），
     * 例如 'www.asoe.cn' 或 'https://www.asoe.cn'，协议会被强制归一化为 https
     */
    hostname?: string;
    /** 自定义字体列表（satori 不读系统字体，中文站点必须提供中文字体） */
    fonts?: FontItem[];
    /** 单个字体文件路径的便捷写法（与 fonts 二选一） */
    fontPath?: string;
    /** 标题最大行数，超过截断加省略号，默认 3 */
    maxTitleLines?: number;
    /** 是否启用增量构建缓存，默认 true */
    cache?: boolean;
    /**
     * 风格预设：'modern'（默认，渐变光斑 + 强调色）或 'minimal'（纯色极简）
     */
    preset?: Preset;
    /**
     * 完整 CSS 背景（支持 linear-gradient / radial-gradient 等渐变写法），
     * 设置后优先于 backgroundColor
     */
    background?: string;
    /** 强调色：装饰线 / 光斑 / 作者标签胶囊，默认 '#38bdf8' */
    accent?: string;
    /**
     * 是否生成卡片清单 manifest.json（输出目录下），
     * 包含每个页面的卡片图地址与标题，可用于搭建 OG 画廊页 / 分享预览
     */
    manifest?: boolean;
    /**
     * 是否同时注入基础 OG 标签：og:title / og:type / og:url / og:description
     * 与 twitter:title / twitter:description（仅在不与已有标签冲突时注入）。
     * 默认 false；若站点已使用专门的 SEO 插件请保持关闭以避免重复注入
     */
    injectBasicMeta?: boolean;
}
/** 解析默认值后的完整配置 */
interface ResolvedOptions {
    width: number;
    height: number;
    template: Template | null;
    backgroundColor: string;
    foreground: string;
    fontFamily: string[];
    fontSize: FontSizes;
    logo: string;
    siteName: string;
    outputDir: string;
    format: 'png' | 'jpeg';
    quality: number;
    hostname: string;
    fonts: FontItem[];
    fontPath: string;
    maxTitleLines: number;
    cache: boolean;
    /** 是否生成卡片清单 manifest.json */
    manifest: boolean;
    /** 是否注入基础 OG 标签 */
    injectBasicMeta: boolean;
    /** 风格预设 */
    preset: Preset;
    /** 完整 CSS 背景（空串表示使用 backgroundColor 纯色） */
    background: string;
    /** 强调色 */
    accent: string;
}
/** 传给 satori 的字体结构 */
interface SatoriFont {
    name: string;
    data: Buffer | ArrayBuffer;
    weight: number;
    style: 'normal' | 'italic';
}
/** 风格预设：modern=渐变光斑+强调色设计感；minimal=纯色极简 */
type Preset = 'modern' | 'minimal';
/** frontmatter ogimage 字段允许的单页覆盖项（ogimage: false 表示禁用该页生成与注入） */
interface OgimageFrontmatterOverrides {
    /** 覆盖背景色（纯色） */
    backgroundColor?: string;
    /** 覆盖完整 CSS 背景，支持渐变（如 linear-gradient(...)），优先于 backgroundColor */
    background?: string;
    /** 覆盖前景色 */
    foreground?: string;
    /** 覆盖强调色（装饰线 / 光斑 / 标签胶囊） */
    accent?: string;
    /** 覆盖标题最大行数 */
    maxTitleLines?: number;
}
/** manifest.json 中单张卡片图的信息 */
interface ManifestImage {
    /** 页面路由路径，如 /posts/hello.html */
    path: string;
    /** 页面标题 */
    title: string;
    /** 输出文件名 */
    file: string;
    /** 卡片图完整 URL（配置了 hostname 时为绝对 HTTPS 地址） */
    url: string;
    width: number;
    height: number;
}
/** manifest.json 结构（输出目录下的卡片图清单） */
interface OgManifest {
    /** 生成时间（ISO 字符串） */
    generatedAt: string;
    count: number;
    images: ManifestImage[];
}

/**
 * 内置默认模板（modern 预设）：
 * 渐变光斑背景 + 顶部强调线 + 大标题（自动换行/截断）+ 摘要 + 作者胶囊与站点名。
 * 需要完全定制时可在插件选项中传入自己的 template 函数覆盖本模板。
 */
declare const defaultTemplate: Template;
/**
 * 渲染单张 OG 卡片图
 *
 * @param ctx     模板上下文（标题、描述、作者、日期、站点名等）
 * @param options 已解析的插件配置
 * @param fonts   satori 字体列表（必须非空，satori 不读系统字体）
 * @returns 编码完成的图片 Buffer
 */
declare function renderOGImage(ctx: TemplateContext, options: ResolvedOptions, fonts: SatoriFont[]): Promise<Buffer>;

/**
 * 拼接 URL 片段，自动处理各段首尾斜杠：
 * joinURL('https://a.cn', '/blog/', 'ogimage', 'x.png')
 *   -> 'https://a.cn/blog/ogimage/x.png'
 *
 * 首段仅去掉尾部斜杠（保留协议头 https:// 的双斜杠），
 * 其余段首尾斜杠全部去除，不会破坏协议头。
 */
declare function joinURL(...parts: string[]): string;
/**
 * 归一化站点主机名：补协议、强制 https、去尾部斜杠
 * 'www.asoe.cn'      -> 'https://www.asoe.cn'
 * 'http://a.cn'      -> 'https://a.cn'（需求要求绝对 HTTPS 路径）
 * 'https://a.cn/'    -> 'https://a.cn'
 */
declare function normalizeHostname(hostname: string): string;
/**
 * 按估算宽度把文本折行；超出 maxLines 时在行尾追加省略号。
 * 这是 satori lineClamp 之外的手动兜底，保证标题不溢出画布。
 *
 * @param text      原始文本（\n 会先替换为空格）
 * @param fontSize  字号
 * @param maxWidth  可用宽度（像素）
 * @param maxLines  最大行数
 */
declare function wrapText(text: string, fontSize: number, maxWidth: number, maxLines: number): string[];
/** 折行结果重新合并为带换行的字符串（satori 中 whiteSpace: 'pre-wrap' 可直接使用） */
declare function joinLines(lines: string[]): string;

/** 插件名：符合 VuePress 官方市场 vuepress-plugin-* 命名规范 */
declare const PLUGIN_NAME = "vuepress-plugin-ogimage";
/**
 * 插件工厂函数
 *
 * @example
 * import { ogimagePlugin } from 'vuepress-plugin-ogimage'
 * plugins: [ogimagePlugin({ hostname: 'www.asoe.cn', siteName: '科技酱的博客' })]
 */
declare const ogimagePlugin: (userOptions?: OgimageOptions) => Plugin;

export { type FontItem, type ManifestImage, type OgManifest, type OgimageFrontmatterOverrides, type OgimageOptions, PLUGIN_NAME, type SatoriNode, type Template, type TemplateContext, ogimagePlugin as default, defaultTemplate, joinLines, joinURL, normalizeHostname, ogimagePlugin, renderOGImage, wrapText };
