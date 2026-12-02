/**
 * 图片格式识别。
 *
 * 为什么不用扩展名判断：
 * 扩展名是可以骗人的。实测有 EPUB 把 XHTML 页面标成 cover-image，
 * 结果那段 HTML 被当成 JPEG 存成了封面，界面上显示成灰色方块，
 * 还会报 "Unsupported image type"。
 *
 * 所以判断图片一律看文件头（魔数），不看文件名。
 */

/** 各格式的文件头 */
const SIGNATURES: Array<{ mime: string; bytes: number[]; offset?: number }> = [
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  { mime: 'image/png', bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  // JPEG: FF D8 FF
  { mime: 'image/jpeg', bytes: [0xff, 0xd8, 0xff] },
  // GIF: "GIF8"
  { mime: 'image/gif', bytes: [0x47, 0x49, 0x46, 0x38] },
  // BMP: "BM"
  { mime: 'image/bmp', bytes: [0x42, 0x4d] },
  // WEBP: "RIFF" .... "WEBP"
  { mime: 'image/webp', bytes: [0x52, 0x49, 0x46, 0x46] },
  // TIFF: "II*\0" (小端) 或 "MM\0*" (大端)
  { mime: 'image/tiff', bytes: [0x49, 0x49, 0x2a, 0x00] },
  { mime: 'image/tiff', bytes: [0x4d, 0x4d, 0x00, 0x2a] },
  // ICO: 00 00 01 00
  { mime: 'image/x-icon', bytes: [0x00, 0x00, 0x01, 0x00] }
]

/**
 * 判断这段字节是不是图片。
 *
 * 认得出来就返回 MIME 类型，认不出来返回 undefined。
 */
export function detectImageMime(buf: Buffer): string | undefined {
  if (!buf || buf.length < 4) return undefined

  for (const sig of SIGNATURES) {
    if (buf.length < sig.bytes.length) continue
    let ok = true
    for (let i = 0; i < sig.bytes.length; i++) {
      if (buf[i] !== sig.bytes[i]) {
        ok = false
        break
      }
    }
    if (ok) {
      // WEBP 要再确认一下 RIFF 后面是不是 WEBP
      if (sig.mime === 'image/webp') {
        const tag = buf.subarray(8, 12).toString('latin1')
        if (tag !== 'WEBP') continue
      }
      return sig.mime
    }
  }
  return undefined
}

/** 这段字节是不是一张能显示的图片 */
export function looksLikeImage(buf: Buffer): boolean {
  return detectImageMime(buf) !== undefined
}
