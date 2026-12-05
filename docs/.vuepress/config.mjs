import { defaultTheme } from '@vuepress/theme-default'
import { viteBundler } from '@vuepress/bundler-vite'
import { defineUserConfig } from 'vuepress'
import { ogimagePlugin } from 'vuepress-plugin-ogimage'

export default defineUserConfig({
  lang: 'zh-CN',
  title: '科技酱的博客',
  description: 'vuepress-plugin-ogimage 插件演示站点',
  // rc 版 CLI 不自带 bundler，需显式指定；演示站关闭 CSS 压缩以绕过 vite 8 内置
  // lightningcss 对 theme-default 旧版 CSS 变量写法的兼容问题。
  // ssr.noExternal：theme rc.142 的 @vuepress/theme-helper 等包会重导出
  // @vuepress/client，若被 SSR 外部化，Node 会直接执行 client 包并撞上
  // 裸 '@internal/*' 导入而构建失败，因此将全部 @vuepress/* 内联
  bundler: viteBundler({
    viteOptions: {
      build: { cssMinify: false },
      ssr: { noExternal: [/^@vuepress\//] },
    },
  }),

  plugins: [
    ogimagePlugin({
      // og:image 补全为绝对 HTTPS 路径
      hostname: 'https://demo.asoe.cn',
      siteName: '科技酱的博客',
      backgroundColor: '#0f172a',
      foreground: '#ffffff',
      // 演示环境使用本机字体；实际项目请提供 .ttf/.otf 字体文件
      fontPath: 'C:/Windows/Fonts/Deng.ttf',
      fontSize: { title: 64, description: 26, meta: 24 },
      maxTitleLines: 3,
      // 生成卡片清单 ogimage/manifest.json（供画廊页 / 分享预览消费）
      manifest: true,
      // 同时注入 og:title / og:type / og:url / og:description 等基础标签，
      // 满足社交平台分享的完整要求（已使用专门 SEO 插件时可关闭）
      injectBasicMeta: true,
      // 增量构建缓存（默认 true）；内容未变化的页面不重复生成
      cache: true,
    }),
  ],

  theme: defaultTheme({
    // 注意：theme-default rc.142 起配置键由 navbar 改名为 nav
    nav: [
      { text: '文章', link: '/posts/' },
      { text: 'OG 卡片', link: '/og/' },
    ],
  }),
})
