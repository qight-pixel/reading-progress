import { createHash } from 'crypto'
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'fs'
import { join } from 'path'
import { app } from 'electron'

/**
 * 笔记图片的缓存目录：~/Library/Application Support/reading-progress/note-images
 * 图片以文件形式存放，避免把几 MB 的 base64 塞进 JSON 数据文件。
 */

/** 缓存目录 */
export function noteImagesDir(): string {
  return join(app.getPath('userData'), 'note-images')
}

/**
 * 把图片文件保存到缓存目录，返回可给 <img> 用的 file:// 路径。
 * 用内容哈希做文件名：同一张图只会存一份，
 * 编辑笔记时反复提交同一张图不会产生重复文件。
 */
export function saveNoteImage(sourcePath: string): string {
  const dir = noteImagesDir()
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })

  const buf = readFileSync(sourcePath)
  const target = join(dir, hashName(buf, extOf(sourcePath)))
  // 已存在就不用再写一遍
  if (!existsSync(target)) writeFileSync(target, buf)
  return `file://${target}`
}

/**
 * 保存一段 base64 数据（粘贴进来的图片），返回 file:// 路径。
 * dataUrl 形如 data:image/png;base64,xxxx
 */
export function saveNoteImageFromDataUrl(dataUrl: string): string {
  const dir = noteImagesDir()
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })

  const m = /^data:image\/([a-zA-Z0-9.+-]+);base64,(.*)$/s.exec(dataUrl)
  if (!m) throw new Error('无法识别的图片数据')
  const buf = Buffer.from(m[2], 'base64')
  const target = join(dir, hashName(buf, extFromMime(m[1])))
  if (!existsSync(target)) writeFileSync(target, buf)
  return `file://${target}`
}

/** 读取缓存的图片，转成 data URL 给渲染层显示 */
export function readNoteImage(storedPath: string): string | undefined {
  if (!storedPath.startsWith('file://')) return undefined
  const path = storedPath.replace('file://', '')
  try {
    if (!existsSync(path)) return undefined
    const buf = readFileSync(path)
    const mime = mimeFromExt(extOf(path))
    return `data:${mime};base64,${buf.toString('base64')}`
  } catch {
    return undefined
  }
}

/** 删除缓存的图片（笔记被删时调用） */
export function removeNoteImage(storedPath: string): void {
  if (!storedPath.startsWith('file://')) return
  const path = storedPath.replace('file://', '')
  try {
    if (existsSync(path)) unlinkSync(path)
  } catch {
    // 忽略删除失败
  }
}

/** 用内容哈希做缓存文件名 */
function hashName(buf: Buffer, ext: string): string {
  return createHash('sha1').update(buf).digest('hex') + ext
}

/** 从路径取扩展名（含点），不认识就返回 .png */
function extOf(filePath: string): string {
  const i = filePath.lastIndexOf('.')
  if (i < 0) return '.png'
  const ext = filePath.slice(i).toLowerCase()
  // 只允许常见的图片扩展名，防止奇怪的路径
  return /^\.(png|jpe?g|gif|webp|bmp|svg)$/.test(ext) ? ext : '.png'
}

/** 从 mime 类型取扩展名 */
function extFromMime(mime: string): string {
  const map: Record<string, string> = {
    png: '.png',
    jpeg: '.jpg',
    jpg: '.jpg',
    gif: '.gif',
    webp: '.webp',
    bmp: '.bmp',
    'svg+xml': '.svg'
  }
  return map[mime.toLowerCase()] ?? '.png'
}

/** 从扩展名取 mime 类型 */
function mimeFromExt(ext: string): string {
  const map: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.bmp': 'image/bmp',
    '.svg': 'image/svg+xml'
  }
  return map[ext.toLowerCase()] ?? 'image/png'
}
