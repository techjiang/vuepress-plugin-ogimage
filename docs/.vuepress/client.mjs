/**
 * VuePress 客户端配置：注册全局组件
 *
 * theme-default rc.142 起不再自动注册 .vuepress/components 目录，
 * 需在此显式注册后才能在 Markdown 中直接使用 <OgGallery />
 */
import { defineClientConfig } from 'vuepress/client'
import OgGallery from './components/OgGallery.vue'

export default defineClientConfig({
  enhance({ app }) {
    app.component('OgGallery', OgGallery)
  },
})
