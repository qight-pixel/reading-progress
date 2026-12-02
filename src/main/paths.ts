import { app } from 'electron'
import { isAbsolute, join, normalize, sep } from 'path'

/**
 * 应用数据目录里的相对路径工具。
 *
 * 为什么不用绝对路径：
 * 笔记里的图片、封面都存在应用数据目录里，如果存绝对路径
 * （比如 file:///Users/xxx/Library/...），一旦换台电脑、
 * 或者从 macOS 搬到 Windows，这些路径就全废了。
 *
 * 所以存相对 userData 的路径（比如 note-images/abc.png），
 * 读的时候再拼回去。这样数据目录整个拷走也能用。
 */

/** 数据根目录：~/Library/Application Support/reading-progress（macOS）/ %APPDATA%\reading-progress（Windows） */
export function dataRoot(): string {
  return app.getPath('userData')
}

/**
 * 把绝对路径转成相对于数据根目录的路径。
 * 不在数据目录里的路径（比如用户自己的 PDF）原样返回。
 */
export function toStoredPath(absolutePath: string): string {
  const root = dataRoot()
  const rel = relative(root, absolutePath)
  // 不在数据目录里（或者跨盘符），就原样返回
  if (rel === null || rel.startsWith('..')) return absolutePath
  return rel.split(sep).join('/')
}

/**
 * 把存下来的路径还原成绝对路径。
 * 兼容三种格式：
 *  1. 相对路径（新格式）：note-images/abc.png
 *  2. file:// URL（旧格式，老数据）
 *  3. 绝对路径（不在数据目录里的文件）
 */
export function resolveStoredPath(stored: string): string {
  if (!stored) return stored
  // 旧格式：file:// 开头的 URL
  if (stored.startsWith('file://')) {
    return decodeURIComponent(stored.replace(/^file:\/\//, ''))
  }
  // 绝对路径
  if (isAbsolute(stored)) return stored
  // 相对路径：拼到数据根目录下
  return join(dataRoot(), stored)
}

/** 相对路径计算（跨盘符时返回 null） */
function relative(from: string, to: string): string | null {
  const fromParts = normalize(from).split(sep).filter(Boolean)
  const toParts = normalize(to).split(sep).filter(Boolean)
  const isWindows = sep === '\\'
  if (isWindows) {
    // Windows 下盘符不同就说明不在同一个目录
    if (fromParts[0]?.toLowerCase() !== toParts[0]?.toLowerCase()) return null
  }
  let i = 0
  while (i < fromParts.length && i < toParts.length && fromParts[i] === toParts[i]) i++
  const up = fromParts.length - i
  const rest = toParts.slice(i)
  if (up === 0 && rest.length === 0) return ''
  return [...Array(up).fill('..'), ...rest].join(sep)
}
