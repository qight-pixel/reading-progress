import { existsSync } from 'fs'
import { app } from 'electron'
import type { Book } from '../shared/types'
import { store } from './store'
import { parseBook } from './parser'
import { readCover, saveCover } from './covers'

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
 * 扫描并补全缺失的封面。
 *
 * 返回修复了多少本。调用方不用等它完成 ——
 * 它是后台异步跑的，补完刷新一下列表就能看到。
 */
export async function repairMissingCovers(): Promise<number> {
  // 只处理有本地文件的电子书
  const candidates = store
    .get()
    .books.filter((b) => b.kind === 'ebook' && b.filePath && existsSync(b.filePath))
    .filter(coverMissing)
    .slice(0, MAX_REPAIR)

  if (candidates.length === 0) return 0

  console.log(`[cover] 发现 ${candidates.length} 本缺封面，开始补全`)

  let fixed = 0
  for (const book of candidates) {
    try {
      // 重新解析原文件拿封面
      const parsed = await parseBook(book.filePath!)
      if (!parsed.cover?.startsWith('data:')) {
        console.log(`[cover] 「${book.meta.title}」没能提取出封面`)
        continue
      }
      const saved = await saveCover(book.filePath!, parsed.cover)
      store.mutate((data) => {
        const b = data.books.find((x) => x.id === book.id)
        if (b) {
          b.cover = saved
          b.updatedAt = new Date().toISOString()
        }
      })
      fixed++
      console.log(`[cover] 已补上「${book.meta.title}」的封面`)
    } catch (err) {
      console.error(`[cover] 补封面失败「${book.meta.title}」:`, err)
    }
  }

  if (fixed > 0) {
    console.log(`[cover] 补全完成，修了 ${fixed} 本`)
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
