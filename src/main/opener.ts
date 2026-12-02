import { shell } from 'electron'
import { existsSync } from 'fs'

/**
 * 用系统默认程序打开文件。
 *
 * 行为和在访达 / 资源管理器里双击文件完全一致：
 * 走系统的文件类型关联，用户把 PDF 的默认程序设成 WPS，
 * 这里就用 WPS 打开。
 */
export async function openWithSystem(filePath: string): Promise<void> {
  if (!existsSync(filePath)) {
    throw new Error(`文件不存在：${filePath}`)
  }
  const err = await shell.openPath(filePath)
  if (err) {
    throw new Error(`无法打开该文件：${err}`)
  }
}
