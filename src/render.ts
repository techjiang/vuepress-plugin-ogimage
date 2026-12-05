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
import type { Preset, ResolvedOptions, SatoriFont, SatoriNode, Template, TemplateContext } from './types.js'

/** satori 的参数类型直接从其函数签名提取，避免额外依赖 React 类型 */
type SatoriElement = Parameters<typeof satori>[0]
type SatoriOptions = NonNullable<Parameters<typeof satori>[1]>

/** 6 位 hex 追加透明度；非 hex 输入原样返回（保证 CSS 合法） */
function withAlpha(hex: string, alpha: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? `${hex}${alpha}` : hex
}

/**
 * 内置默认模板（modern 预设）：
 * 渐变光斑背景 + 顶部强调线 + 大标题（自动换行/截断）+ 摘要 + 作者胶囊与站点名。
 * 需要完全定制时可在插件选项中传入自己的 template 函数覆盖本模板。
 */
export const defaultTemplate: Template = (ctx: TemplateContext): SatoriNode => {
  const { width, height, fontSize, foreground, accent, preset } = ctx
  const padding = Math.round(Math.min(width, height) * 0.078)

  // 标题自动换行 + 截断省略（satori lineClamp 作为第二重保险）
  const titleLines = wrapText(ctx.title, fontSize.title, width - padding * 2 - (preset === 'modern' ? 20 : 0), ctx.maxTitleLines)
  const descriptionLines = wrapText(ctx.description, fontSize.description, width - padding * 2, 2)

  const metaText = [ctx.author, ctx.date].filter(Boolean).join(' · ')

  // 根容器
  const rootStyle: Record<string, unknown> = {
    display: 'flex',
    width: '100%',
    height: '100%',
    boxSizing: 'border-box',
    flexDirection: 'column',
    justifyContent: 'space-between',
    padding: `${padding}px`,
    backgroundColor: ctx.backgroundColor,
    color: foreground,
    fontFamily: ctx.fontFamily.join(', '),
    position: 'relative',
    overflow: 'hidden',
  }
  if (ctx.background) rootStyle.background = ctx.background

  const children: Array<SatoriNode | string> = []

  if (preset === 'modern') {
    // 两个 radial 光斑装饰（右上 / 左下），用强调色低透明度
    children.push(
      {
        type: 'div',
        props: {
          style: {
            display: 'flex',
            position: 'absolute',
            top: Math.round(height * -0.18),
            right: Math.round(width * -0.1),
            width: Math.round(width * 0.42),
            height: Math.round(width * 0.42),
            borderRadius: '50%',
            background: `radial-gradient(circle, ${withAlpha(accent, '55')} 0%, transparent 68%)`,
          },
          children: '',
        },
      },
      {
        type: 'div',
        props: {
          style: {
            display: 'flex',
            position: 'absolute',
            bottom: Math.round(height * -0.24),
            left: Math.round(width * -0.08),
            width: Math.round(width * 0.36),
            height: Math.round(width * 0.36),
            borderRadius: '50%',
            background: `radial-gradient(circle, ${withAlpha(accent, '3a')} 0%, transparent 66%)`,
          },
          children: '',
        },
      },
    )

    // 内容列（在光斑之上）
    children.push({
      type: 'div',
      props: {
        style: {
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          width: '100%',
          height: '100%',
        },
        children: buildModernBody(ctx, {
          titleLines,
          descriptionLines,
          metaText,
          padding,
        }),
      },
    })
  } else {
    // minimal：纯色极简，标题下方一条强调短线呼应
    children.push(buildMinimalBody(ctx, { titleLines, descriptionLines, metaText, padding, width }))
  }

  return { type: 'div', props: { style: rootStyle, children } }
}

/** modern 预设的主体内容 */
function buildModernBody(
  ctx: TemplateContext,
  parts: { titleLines: string[]; descriptionLines: string[]; metaText: string; padding: number },
): SatoriNode[] {
  const { fontSize, accent, foreground } = ctx

  // 顶栏：Logo + 站点名
  const headerChildren: Array<string | SatoriNode> = [
    {
      type: 'div',
      props: {
        style: { display: 'flex', fontSize: fontSize.meta, opacity: 0.85 },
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
  }

  // 中部：强调竖线 + 标题 + 摘要
  const mainChildren: SatoriNode[] = [
    {
      type: 'div',
      props: {
        style: {
          display: 'flex',
          width: Math.max(6, Math.round(fontSize.title * 0.09)),
          borderRadius: '999px',
          background: `linear-gradient(180deg, ${accent} 0%, ${withAlpha(accent, '22')} 100%)`,
        },
        children: '',
      },
    },
    {
      type: 'div',
      props: {
        style: {
          display: 'flex',
          flexDirection: 'column',
          gap: Math.round(fontSize.title * 0.22),
        },
        children: [
          {
            type: 'div',
            props: {
              style: {
                display: 'flex',
                fontSize: fontSize.title,
                fontWeight: 700,
                lineHeight: 1.22,
                whiteSpace: 'pre-wrap',
                lineClamp: ctx.maxTitleLines,
              },
              children: joinLines(parts.titleLines) || ctx.title,
            },
          },
          ...(parts.descriptionLines.length > 0
            ? [
                {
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
                    children: joinLines(parts.descriptionLines),
                  },
                },
              ]
            : []),
        ],
      },
    },
  ]

  // 底栏：作者/日期胶囊 + 站点名
  const footerChildren: SatoriNode[] = [
    {
      type: 'div',
      props: {
        style: {
          display: 'flex',
          fontSize: fontSize.meta,
          color: accent,
          padding: `${Math.round(fontSize.meta * 0.32)}px ${Math.round(fontSize.meta * 0.85)}px`,
          border: `1px solid ${withAlpha(accent, '66')}`,
          borderRadius: '999px',
          backgroundColor: withAlpha(accent, '14'),
        },
        children: parts.metaText || ctx.siteName,
      },
    },
  ]
  if (ctx.siteName && parts.metaText) {
    footerChildren.push({
      type: 'div',
      props: {
        style: { display: 'flex', fontSize: fontSize.meta, opacity: 0.65 },
        children: ctx.siteName,
      },
    })
  }

  return [
    {
      type: 'div',
      props: {
        style: { display: 'flex', alignItems: 'center', gap: Math.round(fontSize.meta * 0.5) },
        children: headerChildren,
      },
    },
    {
      type: 'div',
      props: {
        style: {
          display: 'flex',
          gap: Math.round(fontSize.title * 0.28),
          width: '100%',
        },
        children: mainChildren,
      },
    },
    {
      type: 'div',
      props: {
        style: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: Math.round(fontSize.meta * 0.5),
        },
        children: footerChildren,
      },
    },
  ]
}

/** minimal 预设的主体内容 */
function buildMinimalBody(
  ctx: TemplateContext,
  parts: { titleLines: string[]; descriptionLines: string[]; metaText: string; padding: number; width: number },
): SatoriNode {
  const { fontSize, accent } = ctx

  // 顶栏
  const headerChildren: Array<string | SatoriNode> = [
    {
      type: 'div',
      props: {
        style: { display: 'flex', fontSize: fontSize.meta, opacity: 0.85 },
        children: ctx.siteName,
      },
    },
  ]
  if (ctx.logo) {
    headerChildren.unshift({
      type: 'img',
      props: {
        src: ctx.logo,
        width: Math.round(fontSize.meta * 1.5),
        height: Math.round(fontSize.meta * 1.5),
        style: { objectFit: 'contain' },
      },
    })
  }

  return {
    type: 'div',
    props: {
      style: {
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        width: '100%',
        height: '100%',
      },
      children: [
        {
          type: 'div',
          props: {
            style: { display: 'flex', alignItems: 'center', gap: Math.round(fontSize.meta * 0.5) },
            children: headerChildren,
          },
        },
        {
          type: 'div',
          props: {
            style: {
              display: 'flex',
              flexDirection: 'column',
              gap: Math.round(fontSize.title * 0.24),
            },
            children: [
              {
                type: 'div',
                props: {
                  style: {
                    display: 'flex',
                    fontSize: fontSize.title,
                    fontWeight: 700,
                    lineHeight: 1.24,
                    whiteSpace: 'pre-wrap',
                    lineClamp: ctx.maxTitleLines,
                  },
                  children: joinLines(parts.titleLines) || ctx.title,
                },
              },
              ...(parts.descriptionLines.length > 0
                ? [
                    {
                      type: 'div',
                      props: {
                        style: {
                          display: 'flex',
                          fontSize: fontSize.description,
                          opacity: 0.7,
                          lineHeight: 1.5,
                          whiteSpace: 'pre-wrap',
                          lineClamp: 2,
                        },
                        children: joinLines(parts.descriptionLines),
                      },
                    },
                  ]
                : []),
              {
                type: 'div',
                props: {
                  style: {
                    display: 'flex',
                    width: Math.round(parts.width * 0.12),
                    height: Math.max(4, Math.round(fontSize.meta * 0.2)),
                    background: accent,
                    borderRadius: '999px',
                    opacity: 0.85,
                  },
                  children: '',
                },
              },
            ],
          },
        },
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
                props: { style: { display: 'flex' }, children: parts.metaText || ctx.siteName },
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
