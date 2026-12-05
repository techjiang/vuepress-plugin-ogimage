/**
 * 无类型声明依赖的第三方包 shim：
 * pngjs / jpeg-js 均为纯 JS 的 CommonJS 包，这里补最小类型定义
 */
declare module 'pngjs' {
  const pngjs: {
    PNG: {
      sync: {
        read(buffer: Buffer): { width: number; height: number; data: Buffer }
        write(png: { width: number; height: number; data: Buffer }): Buffer
      }
    }
  }
  export default pngjs
}

declare module 'jpeg-js' {
  const jpeg: {
    encode(
      imageData: { data: Buffer; width: number; height: number },
      quality?: number,
    ): { data: Buffer; width: number; height: number }
    decode(data: Buffer, useTArray?: boolean): {
      width: number
      height: number
      data: Buffer
    }
  }
  export default jpeg
}
