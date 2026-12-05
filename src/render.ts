/**
 * OG 卡片渲染逻辑
 *
 * 渲染管线：模板（satori 元素）→ satori 输出 SVG（文字转路径）→ resvg 光栅化 → PNG / JPEG
 * 全程纯 Node，无需 Puppeteer / 无头浏览器。
 */
import satori from 'satori'
import { Resvg } from '@resvg/resvg-js'
import pngjs from 'pngjs'
import jpeg from 'jpeg-js'
import { joinLines, wrapText } from './utils.js'
import type { ResolvedOptions, SatoriFont, SatoriNode, Template, TemplateContext } from './types.js'

/** satori 的参数类型直接从其函数签名提取，避免额外依赖 React 类型 */
type SatoriElement = Parameters<typeof satori>[0]
type SatoriOptions = NonNullable<Parameters<typeof satori>[1]>

/**
 * 内置默认模板：顶栏（logo + 站点名）、大标题、摘要、底部（作者 · 日期 / 站点名）
 * 需要定制时可在插件选项中传入自己的 template 函数覆盖本模板。
 */
export const defaultTemplate: Template = (ctx: TemplateContext): SatoriNode => {
  const { width, height, fontSize, foreground } = ctx
  const padding = Math.round(Math.min(width, height) * 0.08)

  // 标题自动换行 + 截断省略（需求 4），satori 的 lineClamp 作为第二重保险
  const titleLines = wrapText(ctx.title, fontSize.title, width - padding * 2, ctx.maxTitleLines)
  const descriptionLines = wrapText(ctx.description, fontSize.description, width - padding * 2, 2)

  const metaLeft = [ctx.author, ctx.date].filter(Boolean).join(' · ')

  // 顶栏子节点：有 logo 时补一个 img，占位节点用于 space-between 布局
  const headerChildren: Array<string | SatoriNode> = [
    {
      type: 'div',
      props: {
        style: { display: 'flex', fontSize: fontSize.meta, opacity: 0.92 },
        children: ctx.siteName,
      },
    },
  ]
  if (ctx.logo) {
    headerChildren.unshift({
      type: 'img',
      props: {
        src: ctx.logo,
        width: Math.round(fontSize.meta * 1.6),
        height: Math.round(fontSize.meta * 1.6),
        style: { objectFit: 'contain' },
      },
    })
  } else {
    headerChildren.unshift({ type: 'div', props: { style: { display: 'flex' }, children: '' } })
  }

  // 中部子节点：标题必选，摘要可选
  const mainChildren: SatoriNode[] = [
    {
      type: 'div',
      props: {
        style: {
          display: 'flex',
          fontSize: fontSize.title,
          fontWeight: 700,
          lineHeight: 1.25,
          // pre-wrap 让手动折行的 \n 生效；lineClamp 兜底防溢出
          whiteSpace: 'pre-wrap',
          lineClamp: ctx.maxTitleLines,
        },
        children: joinLines(titleLines) || ctx.title,
      },
    },
  ]
  if (descriptionLines.length > 0) {
    mainChildren.push({
      type: 'div',
      props: {
        style: {
          display: 'flex',
          fontSize: fontSize.description,
          opacity: 0.72,
          lineHeight: 1.5,
          whiteSpace: 'pre-wrap',
          lineClamp: 2,
        },
        children: joinLines(descriptionLines),
      },
    })
  }

  return {
    type: 'div',
    props: {
      style: {
        display: 'flex',
        width: '100%',
        height: '100%',
        // 新版 satori 遵循 CSS 初始值（content-box），必须显式声明，
        // 否则 padding 会把内容撑出画布（右侧站点名被截断、底栏溢出）
        boxSizing: 'border-box',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: `${padding}px`,
        backgroundColor: ctx.backgroundColor,
        color: foreground,
        fontFamily: ctx.fontFamily.join(', '),
        position: 'relative',
        overflow: 'hidden',
      },
      children: [
        // 左上角装饰条
        {
          type: 'div',
          props: {
            style: {
              display: 'flex',
              position: 'absolute',
              top: 0,
              left: padding,
              width: `${Math.round(width * 0.06)}px`,
              height: '6px',
              backgroundColor: foreground,
              borderRadius: '0 0 4px 4px',
            },
            children: '',
          },
        },
        // 顶栏：Logo + 站点名
        {
          type: 'div',
          props: {
            style: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            },
            children: headerChildren,
          },
        },
        // 中部：标题 + 摘要
        {
          type: 'div',
          props: {
            style: {
              display: 'flex',
              flexDirection: 'column',
              gap: Math.round(fontSize.title * 0.28),
            },
            children: mainChildren,
          },
        },
        // 底部：作者 · 日期 / 站点名
        {
          type: 'div',
          props: {
            style: {
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'space-between',
              fontSize: fontSize.meta,
              opacity: 0.8,
            },
            children: [
              {
                type: 'div',
                props: {
                  style: { display: 'flex' },
                  children: metaLeft || ctx.siteName,
                },
              },
              {
                type: 'div',
                props: { style: { display: 'flex' }, children: ctx.siteName },
              },
            ].filter((child) => child.props.children !== ''),
          },
        },
      ],
    },
  }
}

/**
 * 渲染单张 OG 卡片图
 *
 * @param ctx     模板上下文（标题、描述、作者、日期、站点名等）
 * @param options 已解析的插件配置
 * @param fonts   satori 字体列表（必须非空，satori 不读系统字体）
 * @returns 编码完成的图片 Buffer
 */
export async function renderOGImage(
  ctx: TemplateContext,
  options: ResolvedOptions,
  fonts: SatoriFont[],
): Promise<Buffer> {
  const template: Template = options.template ?? defaultTemplate
  const element = await template(ctx)

  // satori：HTML/JSX + CSS 子集 → SVG（文字已转为矢量路径）
  const svg = await satori(element as SatoriElement, {
    width: options.width,
    height: options.height,
    fonts: fonts as SatoriOptions['fonts'],
  })

  return rasterize(svg, options)
}

/**
 * SVG → 位图光栅化：
 * - png：resvg 直接输出；
 * - jpeg：resvg 输出 PNG → pngjs 解码为 RGBA → jpeg-js 编码（可调质量）。
 */
function rasterize(svg: string, options: ResolvedOptions): Buffer {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'original' },
  })
  const pngBuffer = resvg.render().asPng()

  if (options.format === 'png') {
    return Buffer.from(pngBuffer)
  }

  const png = pngjs.PNG.sync.read(Buffer.from(pngBuffer)) as unknown as {
    width: number
    height: number
    data: Buffer
  }
  const encoded = jpeg.encode(
    { data: png.data, width: png.width, height: png.height },
    options.quality,
  )
  return Buffer.from(encoded.data)
}
