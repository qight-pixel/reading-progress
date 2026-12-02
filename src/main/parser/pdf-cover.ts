import { execFile } from 'child_process'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'fs'
import { dirname, join } from 'path'
import { app } from 'electron'
import { renderPdfCoverWithPdfjs } from './pdf-cover-pdfjs'

/**
 * PDF 封面渲染。
 *
 * macOS：用原生 PDFKit（渲染质量最好，中文/特殊字体都正常）。
 *   首次调用时会用 swiftc 编译内置的 PDFCover.swift，
 *   编译结果缓存在 <userData>/bin/pdfcover，之后直接复用。
 *
 * Windows / Linux：用 pdfjs-dist 渲染（跨平台，无需额外工具链）。
 */

/** PDFCover.swift 的候选位置：开发时在项目 scripts/，打包后在 resources/ */
const SOURCE_CANDIDATES = [
  join(__dirname, '../../scripts/PDFCover.swift'),
  join(__dirname, '../scripts/PDFCover.swift'),
  join(process.resourcesPath ?? '', 'scripts/PDFCover.swift'),
  join(app.getAppPath(), 'scripts/PDFCover.swift')
]

function findSource(): string | null {
  for (const p of SOURCE_CANDIDATES) {
    if (p && existsSync(p)) return p
  }
  return null
}

let cachedBinary: string | null = null
let compiling: Promise<string | null> | null = null

function binaryPath(): string {
  return join(app.getPath('userData'), 'bin', 'pdfcover')
}

/** 编译 Swift helper（带缓存）。非 macOS 直接返回 null。 */
async function ensureBinary(): Promise<string | null> {
  // 只有 macOS 才有 swiftc / PDFKit
  if (process.platform !== 'darwin') return null
  if (cachedBinary) return cachedBinary

  const target = binaryPath()
  if (existsSync(target)) {
    cachedBinary = target
    return target
  }

  const source = findSource()
  if (!source) {
    console.error('[cover] 找不到 PDFCover.swift')
    return null
  }

  if (!compiling) {
    compiling = (async () => {
      const dir = dirname(target)
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
      try {
        await run('swiftc', ['-O', '-o', target, source], 120000)
        cachedBinary = target
        return target
      } catch (err) {
        console.error('[cover] 编译 PDFCover.swift 失败:', err)
        return null
      } finally {
        compiling = null
      }
    })()
  }

  return compiling
}

function run(cmd: string, args: string[], timeout: number): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout }, (err) => {
      if (err) reject(err)
      else resolve()
    })
  })
}

/**
 * 渲染 PDF 第一页为 PNG data URL。
 * 失败返回 undefined，调用方可以降级到其它方式。
 */
export async function renderPdfCover(filePath: string, maxSize = 600): Promise<string | undefined> {
  const bin = await ensureBinary()

  // macOS 走原生 PDFKit
  if (bin) {
    const tmpDir = join(app.getPath('temp'), `rp-pdf-${Date.now()}`)
    const outPath = join(tmpDir, 'cover.png')
    try {
      if (!existsSync(tmpDir)) mkdirSync(tmpDir, { recursive: true })
      await run(bin, [filePath, outPath, String(maxSize)], 30000)
      if (existsSync(outPath)) {
        const buf = readFileSync(outPath)
        return `data:image/png;base64,${buf.toString('base64')}`
      }
    } catch (err) {
      console.error('[cover] PDF 渲染失败:', err)
    } finally {
      try {
        rmSync(tmpDir, { recursive: true, force: true })
      } catch {
        // 忽略清理失败
      }
    }
  }

  // Windows / Linux，或者 macOS 原生失败时，用 pdfjs 兜底
  return renderPdfCoverWithPdfjs(filePath, maxSize)
}
