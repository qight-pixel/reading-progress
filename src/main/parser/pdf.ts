import { readFile } from 'fs/promises'
import { basename } from 'path'
import type { Chapter, ParsedMeta } from '../../shared/types'
import { renderPdfCover } from './pdf-cover'
import { pdfjsResourceDirs, ensurePdfWorker } from './pdf-cover-pdfjs'

/** pdfjs-dist 在 Node 下需要一些 polyfill */
async function loadPdfjs(): Promise<any> {
  const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf.mjs')
  return pdfjs
}

/**
 * 清理 PDF 大纲标题里的换行、多余空白和不可见控制字符。
 * 有些 PDF 生成器会在标题末尾写入 0x00 之类的字节。
 */
function cleanTitle(raw: string): string {
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * 解析书签对应的页码。
 * dest 可能是：
 *  - 显式数组 [{num,gen}, "XYZ", x, y, zoom]，直接取第 0 项的页引用
 *  - 命名目标字符串，需要先 getDestination 查表
 *  - 缺失（无效书签）
 */
async function resolveOutlinePage(doc: any, item: any): Promise<number | undefined> {
  try {
    let dest = item?.dest

    if (typeof dest === 'string') {
      // 命名目标
      dest = await doc.getDestination(dest)
    }

    if (!Array.isArray(dest) || dest.length === 0) return undefined

    const pageRef = dest[0]
    if (!pageRef) return undefined

    const index = await doc.getPageIndex(pageRef)
    return typeof index === 'number' ? index + 1 : undefined
  } catch {
    // 单个书签定位失败，跳过页码但保留标题
    return undefined
  }
}

/**
 * 解析 PDF：总页数、文档信息（标题/作者）、书签大纲（章节）
 */
export async function parsePdf(filePath: string): Promise<ParsedMeta> {
  const data = new Uint8Array(await readFile(filePath))
  const pdfjs = await loadPdfjs()
  const dirs = pdfjsResourceDirs()

  // 关键：worker 必须先就位。
  // 打包后 pdf.worker.mjs 不在 bundle 旁边，
  // pdfjs 会抛 "Setting up fake worker failed: Cannot find module ..."，
  // 整个解析流程直接挂掉（页数、目录、封面全都拿不到）。
  await ensurePdfWorker(pdfjs)

  const doc = await pdfjs.getDocument({
    data,
    // 这里只读元数据和书签，不渲染页面，
    // 所以 disableFontFace 开着没关系（省掉字体加载）。
    // 真正要渲染封面时走 renderPdfCover，那边必须关掉它。
    disableFontFace: true,
    isEvalSupported: false,
    useSystemFonts: false,
    // worker 关掉，全部在主线程跑。
    //
    // 踩过的坑（Windows 上封面全是空白方块）：
    // pdfjs 默认开 worker，而 canvas 对象没法结构化克隆传输。
    // 连续两次 getDocument 时第二次会抛
    // "Cannot transfer object of unsupported type."，
    // 渲染封面那一步就静默退化，画出一张纯白小图。
    //
    // parsePdf() 和 renderPdfCover() 正好是连续两次调用，
    // 所以这里必须关掉 worker。
    worker: null,
    // 指定字体路径，Windows 打包后也能正常解析带字体的 PDF
    standardFontDataUrl: dirs.fonts + '/',
    cMapUrl: dirs.cmaps + '/',
    cMapPacked: true
  }).promise

  const totalPages = doc.numPages

  // 1) 文档信息
  let title = ''
  let author = ''
  try {
    const info = await doc.getMetadata()
    const raw = info?.info ?? {}
    title = cleanTitle(String(raw?.Title ?? ''))
    author = cleanTitle(String(raw?.Author ?? ''))
  } catch {
    // 元数据读取失败不影响其他信息
  }

  // 2) 书签大纲 -> 章节
  const chapters: Chapter[] = []
  try {
    const outline = await doc.getOutline()
    if (outline && outline.length > 0) {
      for (const item of outline) {
        const t = cleanTitle(String(item?.title ?? ''))
        if (!t) continue
        const page = await resolveOutlinePage(doc, item)
        chapters.push({ title: t, page })
      }
    }
  } catch {
    // 无大纲的书，用空数组
  }

  // 3) 封面：macOS 用原生 PDFKit，其它平台用 pdfjs 渲染第一页
  const cover = await renderPdfCover(filePath)

  await doc.destroy()

  return {
    format: 'pdf',
    title: title || basename(filePath, '.pdf'),
    author,
    totalPages,
    chapters,
    cover
  }
}
