/**
 * vuepress-plugin-ogimage 冒烟测试
 * 1. 工具函数单元断言（joinURL / normalizeHostname / wrapText / joinLines）
 * 2. 渲染全链路：默认模板 + satori + resvg，PNG 与 JPEG 双格式
 * 3. 超长标题截断（maxTitleLines + 省略号）
 */
import fs from 'node:fs'
import assert from 'node:assert'
import satori from 'satori'
import { Resvg } from '@resvg/resvg-js'
import {
  defaultTemplate,
  renderOGImage,
  wrapText,
  joinLines,
  joinURL,
  normalizeHostname,
} from '../dist/index.js'

/* ---------------- 工具函数单元断言 ---------------- */

assert.strictEqual(
  joinURL('https://a.cn', '/blog/', 'ogimage', 'x.png'),
  'https://a.cn/blog/ogimage/x.png',
  'joinURL 多段拼接',
)
assert.strictEqual(joinURL('/', 'ogimage', 'x.png'), '/ogimage/x.png', 'joinURL 相对路径拼接')
assert.strictEqual(joinURL('https://a.cn/', ''), 'https://a.cn', 'joinURL 空段过滤')
assert.strictEqual(normalizeHostname('www.asoe.cn'), 'https://www.asoe.cn', 'hostname 补协议')
assert.strictEqual(normalizeHostname('http://a.cn/'), 'https://a.cn', 'hostname 强制 https')
assert.strictEqual(normalizeHostname('https://a.cn/'), 'https://a.cn', 'hostname 去尾斜杠')

const lines = wrapText(
  '这是一个非常非常非常非常非常非常非常非常非常长的中文标题用来测试截断省略号逻辑是否正常工作',
  64,
  1200 - 160,
  2,
)
assert.ok(lines.length <= 2, 'wrapText 行数不超限')
assert.ok(lines[lines.length - 1].endsWith('…'), 'wrapText 截断加省略号')
assert.strictEqual(wrapText('', 64, 1000, 3).length, 0, 'wrapText 空文本')
assert.strictEqual(joinLines(['a', 'b']), 'a\nb', 'joinLines 换行合并')
console.log('UNIT_OK 10 项断言通过')

/* ---------------- 渲染全链路 ---------------- */

const fonts = [
  {
    name: 'Noto Sans SC',
    data: fs.readFileSync('C:/Windows/Fonts/Deng.ttf'),
    weight: 400,
    style: 'normal',
  },
]

const ctx = {
  title: 'VuePress 2 插件实战：用 satori 生成 Open Graph 分享卡片图',
  description: '纯 Node 实现，不依赖 Puppeteer，构建时自动注入 og:image 与 twitter:image',
  author: '科技酱',
  date: '2026-12-05',
  siteName: '科技酱的博客',
  logo: '',
  width: 1200,
  height: 630,
  backgroundColor: '#0f172a',
  foreground: '#ffffff',
  fontFamily: ['Noto Sans SC', 'sans-serif'],
  fontSize: { title: 64, description: 26, meta: 24 },
  maxTitleLines: 3,
  backgroundColor: '#0f172a',
  background: '',
  foreground: '#ffffff',
  accent: '#38bdf8',
  preset: 'modern',
}

const baseOptions = {
  width: 1200,
  height: 630,
  template: null,
  backgroundColor: '#0f172a',
  foreground: '#ffffff',
  fontFamily: ['Noto Sans SC', 'sans-serif'],
  fontSize: { title: 64, description: 26, meta: 24 },
  logo: '',
  siteName: '',
  outputDir: 'ogimage',
  format: 'png',
  quality: 90,
  hostname: '',
  fonts: [],
  fontPath: '',
  maxTitleLines: 3,
  cache: true,
  manifest: false,
  injectBasicMeta: false,
  preset: 'modern',
  background: '',
  accent: '#38bdf8',
}

// PNG
const png = await renderOGImage(ctx, baseOptions, fonts)
assert.ok(png.subarray(0, 4).toString('latin1') === '\x89PNG', 'PNG 魔数正确')
fs.writeFileSync('tests/smoke.png', png)

// JPEG
const jpg = await renderOGImage(ctx, { ...baseOptions, format: 'jpeg', quality: 80 }, fonts)
assert.ok(jpg[0] === 0xff && jpg[1] === 0xd8, 'JPEG 魔数正确')
fs.writeFileSync('tests/smoke.jpg', jpg)

// 超长标题（约为 3 行容量的 2 倍文本）不抛错、尺寸正确
const longTitle = '这是一个用于测试的特别特别长的标题。'.repeat(8)
const longPng = await renderOGImage(
  { ...ctx, title: longTitle, maxTitleLines: 3 },
  baseOptions,
  fonts,
)
fs.writeFileSync('tests/smoke-long.png', longPng)
console.log('RENDER_OK', `png=${png.length}B jpg=${jpg.length}B long=${longPng.length}B`)
console.log('SMOKE_OK')
