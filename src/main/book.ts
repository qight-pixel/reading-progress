import { randomUUID } from 'crypto'
import { extname } from 'path'
import type { Book, BookFormat, ParsedMeta } from '../shared/types'

/** 根据扩展名判断格式 */
export function formatOf(filePath: string): BookFormat | null {
  const ext = extname(filePath).toLowerCase()
  if (ext === '.pdf') return 'pdf'
  if (ext === '.epub') return 'epub'
  return null
}

/** 生成新书的初始记录 */
export function createBook(filePath: string, parsed: ParsedMeta): Book {
  const now = new Date().toISOString()
  return {
    id: randomUUID(),
    filePath,
    format: parsed.format,
    meta: {
      title: parsed.title,
      author: parsed.author,
      totalPages: parsed.totalPages,
      chapters: parsed.chapters
    },
    progress: {
      percent: 0,
      percentMode: 'manual',
      chapterIndex: -1,
      page: undefined,
      lastReadAt: undefined,
      secondsSpent: 0
    },
    status: 'want',
    tagIds: [],
    notes: [],
    cover: parsed.cover,
    addedAt: now,
    updatedAt: now
  }
}
