import { execFile } from 'child_process'
import { existsSync } from 'fs'
import { platform } from 'os'
import type { ReaderKind } from '../shared/api'

/** 各阅读器的 bundle id 与应用名 */
const READERS: Record<ReaderKind, { bundleId: string; appName: string; exts: string[] }> = {
  books: {
    bundleId: 'com.apple.iBooksX',
    appName: 'Books',
    exts: ['.epub', '.pdf']
  },
  wps: {
    bundleId: 'com.kingsoft.wpsoffice.mac',
    appName: 'wpsoffice',
    exts: ['.pdf', '.epub', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx']
  },
  preview: {
    bundleId: 'com.apple.Preview',
    appName: 'Preview',
    exts: ['.pdf', '.png', '.jpg', '.jpeg', '.gif', '.tiff', '.heic']
  }
}

/** 该阅读器是否支持这个文件类型 */
export function readerSupports(reader: ReaderKind, filePath: string): boolean {
  const lower = filePath.toLowerCase()
  return READERS[reader].exts.some((ext) => lower.endsWith(ext))
}

/**
 * 用外部阅读器打开书籍。
 * 优先用 bundle id（不受应用改名影响），失败后回退到应用名。
 */
export async function openWithReader(filePath: string, reader: ReaderKind): Promise<void> {
  if (platform() !== 'darwin') {
    throw new Error('当前仅支持 macOS')
  }
  if (!existsSync(filePath)) {
    throw new Error(`文件不存在：${filePath}`)
  }

  const { bundleId, appName } = READERS[reader]

  const attempts: { cmd: string; args: string[] }[] = [
    { cmd: '/usr/bin/open', args: ['-b', bundleId, filePath] },
    { cmd: '/usr/bin/open', args: ['-a', appName, filePath] }
  ]

  let lastError: unknown = null
  for (const attempt of attempts) {
    try {
      await run(attempt.cmd, attempt.args)
      return
    } catch (err) {
      lastError = err
    }
  }

  throw new Error(
    `无法用 ${appName} 打开该文件：${lastError instanceof Error ? lastError.message : String(lastError)}`
  )
}

function run(cmd: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout: 20000 }, (err) => {
      if (err) reject(err)
      else resolve()
    })
  })
}
