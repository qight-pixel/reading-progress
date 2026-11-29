import { createHash } from 'crypto'
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'fs'
import { join } from 'path'
import { app } from 'electron'

/**
 * 封面缓存目录：~/Library/Application Support/reading-progress/covers
 * 封面以文件形式存放，避免把几 MB 的 data URL 塞进 JSON 数据文件。
 */
export function coversDir(): string {
  return join(app.getPath('userData'), 'covers')
}

/** 用文件内容哈希作为缓存文件名，保证同一本书只存一份 */
function cacheName(filePath: string): string {
  return createHash('sha1').update(filePath).digest('hex') + '.img'
}

/**
 * 保存封面 data URL 到磁盘，返回可给 <img> 用的 file:// 路径。
 *
 * key 一般是文件路径；网课的封面用网址当 key，
 * 保证同一个网址只存一份。
 */
export function saveCover(key: string, dataUrl: string): string {
  const dir = coversDir()
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })

  const target = join(dir, cacheName(key))
  // 直接存原始 data URL 内容，读取时原样返回，省去 base64 解码开销
  writeFileSync(target, dataUrl, 'utf-8')
  return `file://${target}`
}

/** 读取缓存的封面 */
export function readCover(storedPath: string): string | undefined {
  if (!storedPath.startsWith('file://')) return undefined
  const path = storedPath.replace('file://', '')
  try {
    if (!existsSync(path)) return undefined
    return readFileSync(path, 'utf-8')
  } catch {
    return undefined
  }
}

/** 删除封面缓存（移除书籍时调用） */
export function removeCover(storedPath: string): void {
  if (!storedPath.startsWith('file://')) return
  const path = storedPath.replace('file://', '')
  try {
    if (existsSync(path)) {
      unlinkSync(path)
    }
  } catch {
    // 忽略删除失败
  }
}
