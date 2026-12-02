import { existsSync, statSync } from 'fs'
import { app } from 'electron'
import type { Book } from '../shared/types'
import { store } from './store'
import { parseBook } from './parser'
import { readCover, saveCover } from './covers'
import { logLine } from './logger'
import { resolveStoredPath } from './paths'
import { isBlankCanvas, renderPdfCoverWithPdfjs } from './parser/pdf-cover-pdfjs'

/**
 * 启动时修复缺失的封面。
 *
 * 为什么需要：
 * 封面是添加书籍时现场提取并存到缓存目录的。
 * 如果缓存文件丢了（比如数据目录没整个拷过去、
 * 或者提取时刚好失败），书还在但封面没了。
 *
 * 这里在启动时扫描一遍，对缺封面的书重新从原文件提取，
 * 补上就完事，不用用户手动重新添加。
 */

/** 一次最多修复多少本，避免启动时卡太久 */
const MAX_REPAIR = 20

/** 一本书的封面是否缺失 */
function coverMissing(book: Book): boolean {
  if (!book.cover) return true
  // 缓存文件读不出来也算缺失
  return !readCover(book.cover)
}

/**
 * 判断封面是不是「坏图」。
 *
 * 除了文件缺失，还有一种情况：文件在，但内容是空白页。
 * 踩过的坑：canvas 加载失败时 pdfjs 不报错，
 * 只是渲染出一张纯白的小图（实测 647 字节）。
 * 这种封面存着没用，界面上显示成灰色方块，比没有还难看。
 */
async function isBrokenCover(book: Book): Promise<boolean> {
  if (!book.cover) return true
  const dataUrl = readCover(book.cover)
  if (!dataUrl) return true

  // data URL 转回 buffer
  const m = /^data:image\/[a-zA-Z0-9.+-]+;base64,(.*)$/s.exec(dataUrl)
  if (!m) return true
  const buf = Buffer.from(m[1], 'base64')

  return isBlankCanvas(buf)
}

/**
 * 扫描并补全缺失的封面。
 *
 * 返回修复了多少本。调用方不用等它完成 ——
 * 它是后台异步跑的，补完刷新一下列表就能看到。
 */
export async function repairMissingCovers(): Promise<number> {
  const allBooks = store.get().books
  logLine(`[cover] 开始扫描，共 ${allBooks.length} 本书`)

  // 逐本记下封面状态，方便定位问题
  for (const b of allBooks) {
    if (b.kind !== 'ebook') continue
    if (!b.cover) {
      logLine(`[cover] 「${b.meta.title}」没有封面记录`)
      continue
    }
    const abs = resolveStoredPath(b.cover)
    const exists = existsSync(abs)
    const size = exists ? statSync(abs).size : 0
    const blank = exists && (await isBrokenCover(b))
    logLine(
      `[cover] 「${b.meta.title}」封面路径=${b.cover} 绝对路径=${abs} 存在=${exists} 大小=${size}${blank ? ' 是空白图' : ''}`
    )
  }

  // 只处理有本地文件的电子书
  // 两种都要补：文件缺失的，和文件在但是空白图的
  const withFiles = allBooks.filter(
    (b) => b.kind === 'ebook' && b.filePath && existsSync(b.filePath)
  )
  const candidates: Book[] = []
  for (const b of withFiles) {
    if (coverMissing(b) || (await isBrokenCover(b))) {
      candidates.push(b)
      if (candidates.length >= MAX_REPAIR) break
    }
  }

  if (candidates.length === 0) {
    logLine(`[cover] 扫描完成，${allBooks.length} 本书里没有缺封面/坏封面的`)
    return 0
  }

  logLine(`[cover] 发现 ${candidates.length} 本缺封面或封面是空白，开始补全`)

  let fixed = 0
  for (const book of candidates) {
    try {
      logLine(`[cover] 正在补「${book.meta.title}」，原文件：${book.filePath}`)
      // 重新解析原文件拿封面
      const parsed = await parseBook(book.filePath!)
      let cover = parsed.cover

      // 解析链路（parseBook）失败时，PDF 还有一条单独的路：
      // 直接调渲染器。parseBook 内部会吞掉异常，
      // 所以这里拿不到 cover 时不知道到底为什么失败，
      // 单独再试一次顺便把错误记下来。
      if (!cover?.startsWith('data:') && book.filePath?.toLowerCase().endsWith('.pdf')) {
        const direct = await renderPdfCoverWithPdfjs(book.filePath)
        if (direct?.startsWith('data:')) {
          cover = direct
        } else {
          logLine(`[cover] 「${book.meta.title}」直接渲染 PDF 也没有封面`)
        }
      }

      if (!cover?.startsWith('data:')) {
        logLine(`[cover] 「${book.meta.title}」没能提取出封面`)
        continue
      }
      const saved = await saveCover(book.filePath!, cover)
      store.mutate((data) => {
        const b = data.books.find((x) => x.id === book.id)
        if (b) {
          b.cover = saved
          b.updatedAt = new Date().toISOString()
        }
      })
      fixed++
      logLine(`[cover] 已补上「${book.meta.title}」的封面`)
    } catch (err) {
      logLine(`[cover] 补封面失败「${book.meta.title}」: ${err instanceof Error ? err.stack : String(err)}`)
    }
  }

  if (fixed > 0) {
    logLine(`[cover] 补全完成，修了 ${fixed} 本`)
  }
  return fixed
}

/**
 * 启动后延迟跑一遍修复。
 *
 * 延后是因为刚启动时主进程还在忙（渲染进程加载、窗口创建），
 * 挤在启动流程里会拖慢首屏。
 */
export function scheduleCoverRepair(): void {
  setTimeout(() => {
    void repairMissingCovers().catch((err) => {
      console.error('[cover] 启动时修复封面出错:', err)
    })
  }, 3000)
}

/** 数据目录（调试用） */
export function userDataDir(): string {
  return app.getPath('userData')
}
