import { defineConfig } from 'tsup'

export default defineConfig({
  // 单入口，类型声明（.d.ts）随构建自动生成到 dist/
  entry: ['src/index.ts'],
  // 仅输出 ESM，适配 VuePress 2 的模块环境
  format: ['esm'],
  target: 'node18',
  platform: 'node',
  // 生成 TypeScript 类型声明
  dts: true,
  sourcemap: true,
  clean: true,
  // package.json 的 dependencies / peerDependencies 会被 tsup 自动 external，
  // 避免把 satori（内含 harfbuzzjs wasm）等打入产物导致运行时解析失败
})
