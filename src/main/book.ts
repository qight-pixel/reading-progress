import { randomUUID } from 'crypto'
import { extname } from 'path'
import type { Book, BookFormat, ParsedMeta } from '../shared/types'

/** 根据扩展名判断格式 */
export function formatOf(filePath: string): BookFormat | null {
  const ext = extname(filePath).toLowerCase()
  if (ext === '.pdf') return 'pdf'
  if (ext === '.epub') return 'epub'
  if (ext === '.txt') return 'txt'
  return null
}

/** 生成新书的初始记录 */
export function createBook(filePath: string, parsed: ParsedMeta): Book {
  const now = new Date().toISOString()
  return {
    id: randomUUID(),
    kind: 'ebook',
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

/** 生成纸质书的初始记录（没有文件，只记页码） */
export function createPaperBook(title: string, author?: string): Book {
  const now = new Date().toISOString()
  return {
    id: randomUUID(),
    kind: 'paper',
    meta: {
      title: title.trim(),
      author: author?.trim() ?? '',
      chapters: []
    },
    progress: {
      percent: 0,
      chapterIndex: -1,
      page: undefined,
      lastReadAt: undefined,
      secondsSpent: 0
    },
    status: 'want',
    tagIds: [],
    notes: [],
    addedAt: now,
    updatedAt: now
  }
}

/** 生成网课的初始记录 */
export function createWebBook(url: string, title: string): Book {
  const now = new Date().toISOString()
  return {
    id: randomUUID(),
    kind: 'web',
    url,
    meta: {
      title: title.trim(),
      author: '',
      chapters: []
    },
    progress: {
      percent: 0,
      chapterIndex: -1,
      page: undefined,
      lastReadAt: undefined,
      secondsSpent: 0
    },
    status: 'want',
    tagIds: [],
    notes: [],
    addedAt: now,
    updatedAt: now,
    progressUnit: '集'
  }
}
