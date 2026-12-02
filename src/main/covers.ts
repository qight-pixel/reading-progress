import { createHash } from 'crypto'
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'fs'
import { join } from 'path'
import { app } from 'electron'
import { resolveStoredPath, toStoredPath } from './paths'
import { downscaleCover } from './image-resize'
import { logLine } from './logger'

/**
 * 封面缓存目录：<userData>/covers
 *
 * 封面以文件形式存放，避免把大图塞进 JSON 数据文件。
 * 存的是相对于 userData 的路径（如 covers/abc.img），
 * 这样数据目录整个拷走也能用。
 *
 * 存的是「已经缩小过的」图片：
 * EPUB 里嵌的封面动辄 1400x2100、2MB+，
 * 原样存下来既占空间，发给渲染层时也会让 <img> 卡一下。
 */
export function coversDir(): string {
  return join(app.getPath('userData'), 'covers')
}

/** 用文件内容哈希作为缓存文件名，保证同一本书只存一份 */
function cacheName(filePath: string): string {
  return createHash('sha1').update(filePath).digest('hex') + '.img'
}

/**
 * 封面缩放后的最大边长。
 * 卡片上封面显示区域大约 150x200 像素，
 * 存 600px 宽足够 retina 屏，再大就是浪费。
 */

/**
 * 保存封面 data URL 到磁盘，返回可给 <img> 用的相对路径。
 *
 * key 一般是文件路径；网课的封面用网址当 key，
 * 保证同一个网址只存一份。
 */
export async function saveCover(key: string, dataUrl: string): Promise<string> {
  const dir = coversDir()
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })

  const target = join(dir, cacheName(key))
  const scaled = await downscaleCover(dataUrl)
  writeFileSync(target, scaled, 'utf-8')
  const stored = toStoredPath(target)
  logLine(`[cover] 已保存封面 ${stored}（${Math.round(scaled.length / 1024)}KB）`)
  return stored
}

/** 读取缓存的封面 */
export function readCover(storedPath: string): string | undefined {
  const path = resolveStoredPath(storedPath)
  try {
    if (!existsSync(path)) return undefined
    const content = readFileSync(path, 'utf-8')
    // 文件损坏 / 不是 data URL 就当没有
    if (!content.startsWith('data:image/')) return undefined
    return content
  } catch {
    return undefined
  }
}

/** 删除封面缓存（移除书籍时调用） */
export function removeCover(storedPath: string): void {
  const path = resolveStoredPath(storedPath)
  try {
    if (existsSync(path)) {
      unlinkSync(path)
    }
  } catch {
    // 忽略删除失败
  }
}
