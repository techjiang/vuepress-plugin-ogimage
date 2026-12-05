/**
 * 增量构建缓存
 *
 * 以「页面内容指纹（hash）」为依据判断是否跳过重新生成：
 * - 指纹包含标题、描述、作者、日期、输出格式、模板源码与全部影响画面的配置；
 * - 指纹一致且输出文件仍存在，则直接复用上次产物；
 * - 缓存文件存放在 VuePress 缓存目录（app.dir.cache）下，随 build 一起清理。
 */
import fs from 'node:fs'
import path from 'node:path'
import type { CacheData } from './types.js'

/** 当前缓存结构版本号，结构变更时递增即可让全部旧缓存失效 */
export const CACHE_VERSION = 1

export function emptyCache(): CacheData {
  return { version: CACHE_VERSION, entries: {} }
}

/**
 * 读取缓存文件，文件缺失或损坏时返回空缓存（容错，不抛异常）
 * @param cacheFile 缓存 JSON 文件绝对路径
 */
export function loadCache(cacheFile: string): CacheData {
  try {
    if (!fs.existsSync(cacheFile)) return emptyCache()
    const data = JSON.parse(fs.readFileSync(cacheFile, 'utf-8')) as CacheData
    if (data?.version !== CACHE_VERSION || typeof data.entries !== 'object') {
      return emptyCache()
    }
    return data
  } catch {
    return emptyCache()
  }
}

/**
 * 写入缓存文件（目录不存在时自动创建，写入失败仅打印警告不中断构建）
 */
export function saveCache(cacheFile: string, data: CacheData): void {
  try {
    fs.mkdirSync(path.dirname(cacheFile), { recursive: true })
    fs.writeFileSync(cacheFile, JSON.stringify(data, null, 2), 'utf-8')
  } catch (err) {
    console.warn(`[plugin-ogimage] ⚠️ 缓存文件写入失败：${(err as Error).message}`)
  }
}
