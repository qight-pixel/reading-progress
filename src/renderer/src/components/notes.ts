import type { Book, Note, NotePosition } from '../../../shared/types'

/** 位置草稿（编辑中的状态） */
export interface NoteLocDraft {
  /** 目录章节下标，-1 表示未指定 */
  chapterIndex: number
  /** 自填章节名 */
  customChapter: string
}

/** 把位置草稿转成 IPC 需要的格式 */
export function toLocation(loc: NoteLocDraft): NotePosition {
  return {
    chapterIndex: loc.chapterIndex,
    customChapter: loc.customChapter.trim() || undefined
  }
}

/**
 * 从笔记还原出位置草稿。
 * 自填章节的笔记（chapterIndex 为 -1 且有标题）要还原到自填输入框里。
 */
export function fromNote(n: Note): NoteLocDraft {
  const isCustom = (n.chapterIndex ?? -1) < 0 && !!n.chapterTitle
  return {
    chapterIndex: isCustom ? -1 : n.chapterIndex ?? -1,
    customChapter: isCustom ? (n.chapterTitle ?? '') : ''
  }
}

/**
 * 算出写新笔记时的默认位置。
 * 优先级：
 *  1. 上次写笔记用的位置（lastNotePosition）—— 有自填就用自填的
 *  2. 当前阅读进度
 */
export function defaultPositionFor(book: Book): NoteLocDraft {
  const last = book.lastNotePosition
  if (last) {
    return {
      chapterIndex: last.chapterIndex ?? -1,
      customChapter: last.customChapter ?? ''
    }
  }
  return {
    chapterIndex: book.progress.chapterIndex,
    customChapter: book.progress.customChapter ?? ''
  }
}

/** 笔记分组：按章节分组，组内按创建时间倒序 */
export interface NoteGroup {
  /** 分组标题 */
  title: string
  /** 目录章节下标，-1 表示未指定 */
  chapterIndex: number
  /** 该组里最新一条笔记的创建时间 */
  latestAt: string
  notes: Note[]
}

/**
 * 把笔记按章节分组。
 *
 * 排序规则：
 * - 组内：优先按手动排序的 sortOrder（拖拽过的笔记）；
 *   没拖拽过的排在拖拽过的前面，彼此之间按创建时间倒序。
 *   组内默认就是时间倒序（最新创建的在最上面）。
 *   用 createdAt 而不是 updatedAt，编辑过笔记不会改变它的位置。
 * - 组间：按该组最新一条笔记的创建时间倒序（最近在读的那章排最上面）。
 */
export function groupNotes(notes: Note[]): NoteGroup[] {
  const groups = new Map<string, NoteGroup>()

  for (const n of notes) {
    const key = n.chapterTitle ?? '__none__'
    if (!groups.has(key)) {
      groups.set(key, {
        title: n.chapterTitle ?? '未指定位置',
        chapterIndex: n.chapterIndex ?? -1,
        latestAt: n.createdAt,
        notes: []
      })
    }
    const g = groups.get(key)!
    g.notes.push(n)
    if (n.createdAt > g.latestAt) g.latestAt = n.createdAt
  }

  for (const g of groups.values()) {
    sortGroupNotes(g.notes)
  }

  // 分组按最新笔记时间倒序（最近记的那章排最上面）
  return [...groups.values()].sort((a, b) => b.latestAt.localeCompare(a.latestAt))
}

/**
 * 组内笔记排序：
 * - 有 sortOrder 的（手动拖过）按 sortOrder 从小到大
 * - 没 sortOrder 的排在前面，彼此之间按创建时间倒序
 */
function sortGroupNotes(notes: Note[]): void {
  notes.sort((a, b) => {
    const ao = a.sortOrder
    const bo = b.sortOrder
    // 都有手动序号：按序号排
    if (ao !== undefined && bo !== undefined) return ao - bo
    // 只有一边有：没拖过的排前面
    if (ao === undefined && bo !== undefined) return -1
    if (ao !== undefined && bo === undefined) return 1
    // 都没有：按创建时间倒序
    return b.createdAt.localeCompare(a.createdAt)
  })
}

/** 笔记的创建时间格式化 */
export function formatNoteTime(iso: string): string {
  return new Date(iso).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}
