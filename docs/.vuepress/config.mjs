import { defaultTheme } from '@vuepress/theme-default'
import { viteBundler } from '@vuepress/bundler-vite'
import { defineUserConfig } from 'vuepress'
import { ogimagePlugin } from 'vuepress-plugin-ogimage'

export default defineUserConfig({
  lang: 'zh-CN',
  title: '科技酱的博客',
  description: 'vuepress-plugin-ogimage 插件演示站点',
  // rc 版 CLI 不自带 bundler，需显式指定；演示站关闭 CSS 压缩以绕过 vite 8 内置
  // lightningcss 对 theme-default 旧版 CSS 变量写法的兼容问题
  bundler: viteBundler({
    viteOptions: { build: { cssMinify: false } },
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
    }),
  ],

  theme: defaultTheme({
    navbar: [{ text: '文章', link: '/posts/' }],
  }),
})
