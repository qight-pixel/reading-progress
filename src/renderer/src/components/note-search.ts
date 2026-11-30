import type { Book, Note } from '../../../shared/types'

/**
 * 笔记搜索。
 *
 * 匹配范围：笔记正文 + 位置标签（章节名）。
 * 忽略大小写，中文直接子串匹配。
 */

/** 把关键词拆成几个词（按空格分），空词忽略 */
export function parseQuery(raw: string): string[] {
  return raw
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
}

/**
 * 一条笔记是否命中关键词。
 * 所有词都要出现（AND 关系）。
 */
export function noteMatches(note: Note, words: string[]): boolean {
  if (!words.length) return true
  const haystack = `${note.text ?? ''} ${note.chapterTitle ?? ''}`.toLowerCase()
  return words.every((w) => haystack.includes(w))
}

/** 一本书里命中的笔记 */
export function matchedNotes(book: Book, words: string[]): Note[] {
  if (!words.length) return book.notes ?? []
  return (book.notes ?? []).filter((n) => noteMatches(n, words))
}

/**
 * 搜索结果。
 * - book：这条结果属于哪本书
 * - notes：命中的笔记
 */
export interface SearchHit {
  book: Book
  notes: Note[]
}

/**
 * 在所有书里搜索。
 *
 * 排序规则：
 * 1. 当前打开的书排最前
 * 2. 其余按「最后添加笔记的时间」倒序（新的在前）
 */
export function searchAllBooks(
  books: Book[],
  words: string[],
  currentBookId: string
): SearchHit[] {
  const hits: SearchHit[] = []
  for (const b of books) {
    const notes = matchedNotes(b, words)
    if (notes.length) hits.push({ book: b, notes })
  }

  // 当前书优先
  hits.sort((a, b) => {
    if (a.book.id === currentBookId) return -1
    if (b.book.id === currentBookId) return 1
    return lastNoteTime(b.book) - lastNoteTime(a.book)
  })
  return hits
}

/** 一本书里最新一条笔记的时间戳（没有笔记就是 0） */
function lastNoteTime(book: Book): number {
  let latest = 0
  for (const n of book.notes ?? []) {
    const t = Date.parse(n.createdAt)
    if (!Number.isNaN(t) && t > latest) latest = t
  }
  return latest
}

/**
 * 把文本按关键词切成片段，方便高亮。
 * 返回 [{ text, hit }] 这样的数组。
 */
export interface TextPart {
  text: string
  hit: boolean
}

/** 高亮：把所有命中的词标出来 */
export function highlightParts(text: string, words: string[]): TextPart[] {
  if (!text || !words.length) return [{ text: text ?? '', hit: false }]

  // 收集所有命中位置，标记成区间
  const lower = text.toLowerCase()
  const marks: [number, number][] = []
  for (const w of words) {
    if (!w) continue
    let from = 0
    while (true) {
      const idx = lower.indexOf(w, from)
      if (idx < 0) break
      marks.push([idx, idx + w.length])
      from = idx + w.length
    }
  }
  if (!marks.length) return [{ text, hit: false }]

  // 合并重叠区间
  marks.sort((a, b) => a[0] - b[0])
  const merged: [number, number][] = []
  for (const m of marks) {
    const last = merged[merged.length - 1]
    if (last && m[0] <= last[1]) {
      last[1] = Math.max(last[1], m[1])
    } else {
      merged.push([m[0], m[1]])
    }
  }

  const parts: TextPart[] = []
  let cursor = 0
  for (const [s, e] of merged) {
    if (s > cursor) parts.push({ text: text.slice(cursor, s), hit: false })
    parts.push({ text: text.slice(s, e), hit: true })
    cursor = e
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor), hit: false })
  return parts
}
