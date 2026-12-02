/**
 * 图片缩放（不依赖 electron，方便单测）。
 *
 * 用途：把 EPUB 里嵌的原图封面压到适合卡片显示的尺寸。
 * EPUB 的封面动辄 1400x2100、2MB+，原样存着既占空间，
 * 发给渲染层时也会让 <img> 卡一下。
 */
import { loadCanvas } from './canvas-native'

/**
 * 封面缩放后的最大边长。
 * 卡片上封面显示区域大约 150x200 像素，
 * 存 600px 宽足够 retina 屏，再大就是浪费。
 */
export const MAX_COVER_EDGE = 600

/**
 * 把封面 data URL 缩小到合适尺寸。
 *
 * 缩小失败就原样返回（总比没有封面好）。
 */
export async function downscaleCover(
  dataUrl: string,
  maxEdge = MAX_COVER_EDGE
): Promise<string> {
  try {
    const { createCanvas, loadImage } = await loadCanvas()

    // data URL -> buffer
    const m = /^data:image\/[a-zA-Z0-9.+-]+;base64,(.*)$/s.exec(dataUrl)
    if (!m) return dataUrl
    const buf = Buffer.from(m[1], 'base64')

    const img = await loadImage(buf)
    const w = img.width
    const h = img.height
    const longest = Math.max(w, h)
    // 已经够小了就不折腾了
    if (longest <= maxEdge) return dataUrl

    const scale = maxEdge / longest
    const canvas = createCanvas(
      Math.max(1, Math.round(w * scale)),
      Math.max(1, Math.round(h * scale))
    )
    const ctx = canvas.getContext('2d')
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)

    // 统一存成 PNG（无损、体积对照片也够小）
    const png = canvas.toBuffer('image/png')
    return `data:image/png;base64,${png.toString('base64')}`
  } catch (err) {
    console.error('[cover] 封面缩放失败，用原图:', err)
    return dataUrl
  }
}
