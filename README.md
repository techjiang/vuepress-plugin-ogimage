# vuepress-plugin-ogimage

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](./LICENSE)
[![Node.js >= 18](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)](./package.json)
[![VuePress 2](https://img.shields.io/badge/VuePress-2-3eaf7c.svg)](https://v2.vuepress.vuejs.org/zh/)
[![Author: 科技酱](https://img.shields.io/badge/Author-%E7%A7%91%E6%8A%80%E9%85%B1-ff6e9c.svg)](https://github.com/techjiang/)

VuePress 2 插件：**构建时**自动为每篇文章生成 Open Graph 分享卡片图（1200x630 PNG / JPEG），并向页面 `<head>` 注入 `<meta property="og:image">` 与 `<meta name="twitter:image">`，让分享到微信 / 微博 / X(Twitter) / Telegram 等社交平台时展示精美卡片。

- 基于 [satori](https://github.com/vercel/satori) 服务端渲染 + [resvg-js](https://github.com/nickbabcock/resvg-js) 光栅化，**纯 Node 实现，不依赖 Puppeteer**
- 读取 frontmatter 的 `title` / `description` / `author` / `date` / `image`；**frontmatter 已提供 `image` 时跳过生成、直接引用**
- frontmatter `ogimage: false` 单页禁用；`ogimage: { backgroundColor, foreground, maxTitleLines }` 单页覆盖配色
- 标题过长自动换行，超出最大行数截断加省略号，不溢出画布
- `og:image` 基于 `hostname` + 站点 `base` 补全为**绝对 HTTPS 路径**
- 构建结束打印生成数量统计；缺 `title` 的页面输出中文警告与文件路径
- 增量构建缓存：内容 / 配置 / 字体 / 模板指纹未变化的页面不重复生成
- dev 模式监听页面增删改：变更页即时重生成，删除页自动清理产物与缓存

## 目录结构

```text
vuepress-plugin-ogimage/
├─ package.json          # 官方规范命名 vuepress-plugin-*，peerDependencies: vuepress
├─ LICENSE               # Apache-2.0
├─ tsconfig.json
├─ tsup.config.ts        # tsup 打包配置（ESM + .d.ts）
├─ README.md
├─ src/
│  ├─ index.ts           # 插件入口：head 注入 / 批量生成 / 统计 / 缓存 / dev 热更新
│  ├─ render.ts          # satori 渲染 + 默认模板 + PNG/JPEG 光栅化
│  ├─ cache.ts           # 增量构建缓存读写
│  ├─ utils.ts           # URL 拼接、换行截断、字体与 Logo 加载、指纹
│  ├─ types.ts           # 类型声明（选项 / 模板上下文 / 缓存结构）
│  └─ shims.d.ts         # pngjs / jpeg-js 最小类型 shim
├─ tests/smoke.mjs       # 渲染冒烟测试
└─ dist/                 # 构建产物（npm run build 生成）
```

## 安装

```bash
npm install -D vuepress-plugin-ogimage
# 或
pnpm add -D vuepress-plugin-ogimage
```

## 在 .vuepress/config.ts 中使用

```ts
import { defineUserConfig } from 'vuepress'
import { defaultTheme } from '@vuepress/theme-default'
import { ogimagePlugin } from 'vuepress-plugin-ogimage'

export default defineUserConfig({
  base: '/blog/',

  plugins: [
    ogimagePlugin({
      // 站点主机名：og:image / twitter:image 会以此为前缀补全为绝对 HTTPS 路径
      // （http 会自动升级为 https；不传时 og:image 为相对路径并打印警告）
      hostname: 'www.asoe.cn',

      // 卡片尺寸（默认 1200 x 630）
      width: 1200,
      height: 630,

      // 输出格式：'png'（默认）或 'jpeg'；quality 仅对 jpeg 生效（0-100，默认 90）
      format: 'png',
      quality: 90,

      // 输出目录：默认 'ogimage'，即 .vuepress/public/ogimage/；
      // 也可以传绝对路径直接指定磁盘目录
      outputDir: 'ogimage',

      // 站点名（默认取站点标题），渲染在卡片顶部与底部
      siteName: '科技酱的博客',

      // 站点 Logo：本地路径或 URL，渲染在卡片顶部（读取为 base64 data URI）
      logo: './logo.png',

      // 配色
      backgroundColor: '#0f172a',
      foreground: '#ffffff',

      // 字体族（satori 不读系统字体，中文站点必须提供中文字体文件）
      fontFamily: ['Noto Sans SC', 'sans-serif'],

      // 字体文件：单文件便捷写法，或用 fonts 列表传多字重
      fontPath: './fonts/NotoSansSC-Regular.otf',
      // fonts: [
      //   { name: 'Noto Sans SC', path: './fonts/NotoSansSC-Regular.otf', weight: 400 },
      //   { name: 'Noto Sans SC', path: './fonts/NotoSansSC-Bold.otf', weight: 700 },
      // ],
      // 不配置字体时，插件会尝试下载 Noto Sans SC 并缓存到 VuePress 缓存目录

      // 字号：数字 = 主标题字号；或分项设置
      fontSize: { title: 64, description: 26, meta: 24 },

      // 标题最大行数，超出截断加省略号（默认 3）
      maxTitleLines: 3,

      // 风格预设：'modern'（默认，渐变光斑 + 强调色设计感）或 'minimal'（纯色极简）
      preset: 'modern',

      // 强调色：渐变竖线 / 光斑 / 作者标签胶囊（默认 '#38bdf8'）
      accent: '#38bdf8',

      // 完整 CSS 背景，支持任意渐变写法（设置后优先于 backgroundColor）
      background: 'linear-gradient(135deg, #0f172a 0%, #1e3a5f 55%, #155e75 100%)',

      // 生成卡片清单 ogimage/manifest.json（每页的卡片图地址与标题），
      // 可用于搭建 OG 画廊页 / 分享预览组件
      manifest: true,

      // 同时注入 og:title / og:type / og:url / og:description 与
      // twitter:title / twitter:description（仅补缺不覆盖），
      // 开启后无需额外 SEO 插件即可满足社交平台分享的完整要求；
      // 若站点已使用专门 SEO 插件请保持关闭以避免重复注入
      injectBasicMeta: true,

      // 增量构建缓存（默认 true）；内容未变化的页面不重复生成
      cache: true,
    }),
  ],

  theme: defaultTheme({}),
})
```

### 卡片画廊 / 分享预览（manifest）

开启 `manifest: true` 后，插件会在输出目录生成 `ogimage/manifest.json`：

```json
{
  "generatedAt": "2026-12-05T06:19:20.568Z",
  "count": 6,
  "images": [
    {
      "path": "/posts/hello.html",
      "title": "用 satori 生成 Open Graph 分享卡片图",
      "file": "posts-hello-258a63ef.png",
      "url": "https://www.asoe.cn/ogimage/posts-hello-258a63ef.png",
      "width": 1200,
      "height": 630
    }
  ]
}
```

配合一个客户端组件 `fetch` 该清单，即可搭建「分享卡片画廊」：以社交平台卡片样式展示每篇文章的分享图，并可实时读取当前页 `<head>` 中注入的全部 OG 标签自证生效。参考组件实现（`OgGallery.vue`）：

```vue
<script setup>
import { onMounted, ref } from 'vue'
import { useSiteData } from '@vuepress/client'

const siteData = useSiteData()
const images = ref([])
const metas = ref([])

onMounted(async () => {
  const base = siteData.value.base || '/'
  // 读取插件生成的卡片清单
  const res = await fetch(`${base}ogimage/manifest.json`)
  images.value = (await res.json()).images ?? []
  // 实时读取当前页 <head> 中注入的 OG / Twitter 标签
  const nodes = document.head.querySelectorAll('meta[property^="og:"], meta[name^="twitter:"]')
  metas.value = Array.from(nodes).map((node) => ({
    key: node.getAttribute('property') || node.getAttribute('name'),
    content: node.getAttribute('content') || '',
  }))
})
</script>

<template>
  <div>
    <div v-for="item in images" :key="item.file">
      <img :src="`${siteData.base}ogimage/${item.file}`" :alt="item.title" />
      <p>{{ item.title }}</p>
    </div>
    <ul>
      <li v-for="m in metas" :key="m.key">{{ m.key }}: {{ m.content }}</li>
    </ul>
  </div>
</template>
```

在 `.vuepress/client.mjs` 中注册后即可在任意 Markdown 页面使用：

```ts
import { defineClientConfig } from 'vuepress/client'
import OgGallery from './components/OgGallery.vue'

export default defineClientConfig({
  enhance({ app }) {
    app.component('OgGallery', OgGallery)
  },
})
```

## frontmatter 行为

| 字段 | 作用 |
| --- | --- |
| `title` | 卡片主标题；**缺失且无 `image` 时无法生成**，构建时输出中文警告与文件路径 |
| `description` | 卡片摘要（最多 2 行，超出截断） |
| `author` | 底部作者信息 |
| `date` | 底部日期（自动格式化为 `YYYY-MM-DD`） |
| `image` | **已提供则跳过生成**，直接注入该图片地址（相对路径按站点根解析，自动补全为绝对 HTTPS URL） |
| `ogimage: false` | 单页禁用：不生成、不注入 |
| `ogimage: { ... }` | 单页覆盖：`backgroundColor` / `background`（支持渐变） / `foreground` / `accent` / `maxTitleLines` |

```yaml
---
title: 用 satori 生成 Open Graph 分享卡片
description: 纯 Node 实现，无需 Puppeteer
author: 科技酱
date: 2026-12-05
# image: /assets/cover.jpg        # 已有封面图时直接使用，不再生成
# ogimage: false                   # 本页禁用 OG 图
ogimage:
  backgroundColor: '#1e293b'       # 本页使用不同配色
  foreground: '#facc15'
---
```

## 自定义模板

`template` 是一个返回 satori 兼容元素的函数（支持纯对象、`h()` 或 JSX）。
插件同时导出 `wrapText` / `joinLines`（自动换行与省略号）和 `renderOGImage`（手动渲染），可在自定义模板中直接复用：

```ts
import { ogimagePlugin, wrapText, joinLines } from 'vuepress-plugin-ogimage'

ogimagePlugin({
  hostname: 'www.asoe.cn',
  template: (ctx) => {
    const lines = wrapText(ctx.title, ctx.fontSize.title, ctx.width - 160, 2)
    return {
      type: 'div',
      props: {
        style: {
          display: 'flex',
          width: '100%',
          height: '100%',
          flexDirection: 'column',
          justifyContent: 'center',
          padding: '80px',
          backgroundColor: ctx.backgroundColor,
          color: ctx.foreground,
          fontFamily: ctx.fontFamily.join(', '),
        },
        children: [
          { type: 'div', props: { style: { display: 'flex', fontSize: ctx.fontSize.meta, opacity: 0.8 }, children: ctx.siteName } },
          { type: 'div', props: { style: { display: 'flex', fontSize: ctx.fontSize.title, fontWeight: 700, whiteSpace: 'pre-wrap' }, children: joinLines(lines) } },
          { type: 'div', props: { style: { display: 'flex', fontSize: ctx.fontSize.meta, opacity: 0.7 }, children: `${ctx.author} · ${ctx.date}` } },
        ],
      },
    }
  },
})
```

`ctx`（`TemplateContext`）可用字段：`title` / `description` / `author` / `date` / `siteName` / `logo` / `width` / `height` / `backgroundColor` / `foreground` / `fontFamily` / `fontSize` / `maxTitleLines`。

## 常见问题

**为什么 dev 模式下查看网页源代码看不到 og:image？**
VuePress dev 是纯客户端渲染（CSR），返回的 HTML 只是挂载壳；meta 标签由客户端运行时写入 `document.head`，且**生产构建（SSG）的 HTML 源码中一定存在**。验证注入请以 `vuepress build` 产物为准，或访问演示站的「OG 卡片」页实时查看当前页注入的标签。

**图片里的中文显示为空白/方框？**
satori 不读取系统字体，必须提供中文字体文件（`fontPath` / `fonts`），未配置时插件会尝试下载 Noto Sans SC。

**theme-default rc.142 相关**：主题配置键 `navbar` 已更名为 `nav`；`.vuepress/components` 不再自动注册，需在 `.vuepress/client.mjs` 中用 `defineClientConfig` 手动注册；若构建报 `Cannot find package '@internal/routes'`，请在 `viteOptions.ssr.noExternal` 中加入 `/^@vuepress\//`（详见 `docs/.vuepress/config.mjs` 注释）。

## 上线发布检查清单

- [ ] `hostname` 配置为**真实线上域名**（og:image / og:url 必须是绝对 HTTPS 地址，社交平台才能抓取）
- [ ] 提供中文字体文件并通过 `fontPath` / `fonts` 指定
- [ ] 执行 `vuepress build`，抽查 `dist/**/*.html` 源码确认 `<meta property="og:image">` 等标签存在且 URL 可访问（生产 HTML 才包含 meta，dev 看不到是正常现象）
- [ ] 将文章链接粘贴到微信 / X(Twitter) / Telegram 等平台验证卡片展示（各平台有缓存，可先用其官方调试器刷新）
- [ ] 已有封面图的页面用 frontmatter `image` 直引，不重复生成

## 运行时行为

- 注入的标签：`og:image`、`og:image:width`、`og:image:height`、`og:image:alt`、`twitter:image`、`twitter:card`（页面未配置时补充 `summary_large_image`）。
- 图片写入 `.vuepress/public/ogimage/`（可在 `outputDir` 自定义），文件名 = 路径 slug + 路径短哈希 + 扩展名。
- dev 模式下页面新建 / 修改会即时重新生成，删除页面会同步清理图片与缓存。
- 构建日志示例：

```text
[vuepress-plugin-ogimage] ⚠️ 页面缺少 title，无法生成 OG 分享图：notes/untitled.md
[vuepress-plugin-ogimage] ✅ OG 分享图处理完成：新生成 12 张，缓存复用 87 张，跳过 2 张（frontmatter 已提供 image），禁用 1 个，无标题 1 个
```

## 收录到 VuePress 官方插件市场

本插件遵循 [VuePress 市场贡献指南](https://marketplace.vuejs.press/zh/reference/contributing.html)：

- 命名符合官方规范：`vuepress-plugin-ogimage`；
- 开源协议 Apache-2.0（市场接受 MIT / Apache-2.0）；
- 收录分类：**[新功能（feature）](https://marketplace.vuejs.press/zh/plugins/feature.html)**；
- 收录方式：向 [vuepress-marketplace](https://github.com/vuepress-marketplace/vuepress-marketplace) 仓库提交 PR，编辑 `config/plugins/feature.json` 将本插件添加到列表末尾，PR 正文包含以下承诺：

> - 我的作品是 VuePress 2 的插件或主题，或与 VuePress 2 相关的工具。
> - 我的作品是开源的，并处于 Apache-2.0 协议下。
> - 我已经建立了关于我的工作的详细文档，因此其他人可以了解如何使用它。
> - 我的工作现在可以配合最新的 VuePress 2 版本，我将继续支持以后的 VuePress 2 版本。
> - 我保证如果我放弃我的项目，我会打开另一个 PR 来删除它。

## 开发

```bash
npm install
npm run build      # tsup 打包（ESM + .d.ts）
npm run typecheck  # tsc --noEmit
npm test           # 渲染冒烟测试
```

## 作者 / Author

**科技酱 (TechSauce)** —— 同一个世界，同一个互联网！

- 技术文档：https://docs.asoe.cn
- GitHub：https://github.com/techjiang/
- 哔哩哔哩：https://space.bilibili.com/1768832152
- 邮箱：official@tech.asoe.cn
- 玲珑论坛：https://forums.asoe.cn/
- QQ 群：291974598 ｜ QQ 群②：474819022 ｜ QQ 群③：631167288

## 许可证

[Apache-2.0](./LICENSE) © 2026 科技酱 (TechSauce)
