<script setup>
import { onMounted, ref } from 'vue'
import { useSiteData } from '@vuepress/client'

const siteData = useSiteData()
const loading = ref(true)
const failed = ref(false)
const images = ref([])
const metas = ref([])

onMounted(async () => {
  const base = siteData.value.base || '/'
  // 读取插件生成的卡片清单（manifest: true 时输出到 ogimage/manifest.json）
  try {
    const res = await fetch(`${base}ogimage/manifest.json`)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const manifest = await res.json()
    images.value = manifest.images ?? []
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
  // 实时读取当前页 <head> 中注入的 OG / Twitter 标签，自证注入生效
  const nodes = document.head.querySelectorAll(
    'meta[property^="og:"], meta[name^="twitter:"]',
  )
  metas.value = Array.from(nodes).map((node) => ({
    key: node.getAttribute('property') || node.getAttribute('name'),
    content: node.getAttribute('content') || '',
  }))
})
</script>

<template>
  <div class="og-gallery">
    <h2 id="分享卡片预览" tabindex="-1">
      分享卡片预览
      <a class="header-anchor" href="#分享卡片预览" aria-hidden="true">#</a>
    </h2>
    <p class="og-tip">
      以下卡片即社交平台（微信 / X / Telegram 等）分享对应文章链接时展示的效果，
      全部由插件在构建时自动生成，无需手工设计任何配图。
    </p>
    <p v-if="loading" class="og-tip">加载中…</p>
    <p v-else-if="failed" class="og-tip">
      ⚠️ 未找到 ogimage/manifest.json —— 请确认插件已开启 manifest: true 并重新构建。
    </p>
    <div v-else class="og-cards">
      <div v-for="item in images" :key="item.file" class="og-card">
        <a class="og-card-link" :href="item.path">
          <img
            class="og-card-img"
            :src="`${siteData.base}ogimage/${item.file}`"
            :alt="item.title"
            loading="lazy"
          />
          <div class="og-card-body">
            <div class="og-card-site">{{ siteData.title }}</div>
            <div class="og-card-title">{{ item.title }}</div>
            <div class="og-card-file">{{ item.file }} · {{ item.width }}x{{ item.height }}</div>
          </div>
        </a>
      </div>
    </div>

    <h2 id="本页注入的-og-标签" tabindex="-1">
      本页注入的 OG 标签
      <a class="header-anchor" href="#本页注入的-og-标签" aria-hidden="true">#</a>
    </h2>
    <p class="og-tip">
      下面是插件实时写入当前页面 &lt;head&gt; 的全部 OG / Twitter 标签（从
      document.head 读取），生产构建的 HTML 源码中同样存在，社交平台按此渲染分享卡片。
    </p>
    <ul class="og-metas">
      <li v-for="m in metas" :key="m.key">
        <code>&lt;meta {{ m.key.startsWith('og:') ? 'property' : 'name' }}="{{ m.key }}" content="{{ m.content }}"&gt;</code>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.og-tip {
  opacity: 0.75;
  font-size: 0.92em;
}
.og-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 16px;
}
.og-card {
  border: 1px solid #475569;
  border-radius: 12px;
  overflow: hidden;
  background: #1e293b;
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}
.og-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);
}
.og-card-link {
  display: block;
  color: inherit;
  text-decoration: none;
}
.og-card-img {
  display: block;
  width: 100%;
  aspect-ratio: 1200 / 630;
  object-fit: cover;
}
.og-card-body {
  padding: 10px 12px 12px;
}
.og-card-site {
  font-size: 12px;
  opacity: 0.6;
}
.og-card-title {
  margin-top: 2px;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.og-card-file {
  margin-top: 6px;
  font-size: 11px;
  font-family: ui-monospace, monospace;
  opacity: 0.5;
  word-break: break-all;
}
.og-metas {
  list-style: none;
  padding: 0;
  margin: 0;
}
.og-metas li {
  margin: 6px 0;
}
.og-metas code {
  font-size: 12px;
  word-break: break-all;
  white-space: pre-wrap;
}
</style>
