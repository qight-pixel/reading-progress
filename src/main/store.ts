import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { join } from 'path'
import type { AppData, Book, Note } from '../shared/types'
import { migrateProgress } from '../shared/progress'
import { toStoredPath } from './paths'

// v6: 新增 kind 字段（电子书 / 纸质书 / 网课）
// v7: 图片/封面路径从 file:// 绝对路径改成相对数据目录的相对路径
const DATA_VERSION = 7

function emptyData(): AppData {
  return { version: DATA_VERSION, books: [], tags: [], tagOrder: [], notesBookOrder: [] }
}

/**
 * 把老笔记补上 chapterIndex 字段。
 * 早期版本只存了 chapterTitle 快照，没有下标，迁移时置为 -1。
 */
function migrateNote(raw: any): Note {
  return {
    id: raw?.id,
    text: raw?.text ?? '',
    createdAt: raw?.createdAt ?? new Date().toISOString(),
    updatedAt: raw?.updatedAt ?? raw?.createdAt ?? new Date().toISOString(),
    chapterIndex: typeof raw?.chapterIndex === 'number' ? raw.chapterIndex : -1,
    chapterTitle: raw?.chapterTitle,
    images: Array.isArray(raw?.images) ? raw.images.map(migratePath) : undefined,
    sortOrder: typeof raw?.sortOrder === 'number' ? raw.sortOrder : undefined
  }
}

/**
 * 把老的 file:// 绝对路径改成相对数据目录的相对路径。
 *
 * 为什么要改：绝对路径里带着用户名和系统目录，
 * 换台电脑（比如从 macOS 搬到 Windows）就全废了。
 * 相对路径只要数据目录在，图片就能找到。
 *
 * 不在数据目录里的路径原样保留。
 */
function migratePath(p: string): string {
  if (typeof p !== 'string' || !p) return p
  if (!p.startsWith('file://')) return p
  const abs = decodeURIComponent(p.replace(/^file:\/\//, ''))
  return toStoredPath(abs)
}

/**
 * 把读到的原始数据升级到当前结构。
 * 老版本没有 kind / notes / tagOrder / notesBookOrder 字段，需要补齐，
 * 否则渲染层读到 undefined 会崩。
 */
function migrate(raw: any): AppData {
  const base = emptyData()
  if (!raw || typeof raw !== 'object') return base

  const books: Book[] = Array.isArray(raw.books) ? raw.books : []
  const migratedBooks = books.map((b: any) => ({
    ...b,
    // 老版本只有电子书，kind 一律补成 ebook
    kind: (b?.kind ?? 'ebook') as Book['kind'],
    progress: migrateProgress(b?.progress, b?.meta?.totalPages),
    notes: Array.isArray(b?.notes) ? b.notes.map(migrateNote) : [],
    tagIds: Array.isArray(b?.tagIds) ? b.tagIds : [],
    lastNotePosition: b?.lastNotePosition ?? undefined,
    // 封面路径也一并从 file:// 转成相对路径
    cover: typeof b?.cover === 'string' ? migratePath(b.cover) : b?.cover
  }))

  const tags = Array.isArray(raw.tags) ? raw.tags : []
  // 老数据没有 tagOrder，按已有顺序生成一份
  const tagOrder = Array.isArray(raw.tagOrder)
    ? raw.tagOrder.filter((id: string) => tags.some((t: any) => t.id === id))
    : tags.map((t: any) => t.id)

  // 把没收录进 tagOrder 的标签补到末尾，避免拖拽排序后新标签丢失
  for (const t of tags) {
    if (!tagOrder.includes(t.id)) tagOrder.push(t.id)
  }

  // 汇总页的书籍顺序。老数据没有就按现有顺序生成一份
  const notesBookOrder = Array.isArray(raw.notesBookOrder)
    ? raw.notesBookOrder.filter((id: string) => migratedBooks.some((b: any) => b.id === id))
    : migratedBooks.map((b: any) => b.id)

  return {
    version: DATA_VERSION,
    books: migratedBooks,
    tags,
    tagOrder,
    notesBookOrder
  }
}

/** 数据目录：~/Library/Application Support/reading-progress */
function dataDir(): string {
  return join(app.getPath('userData'), 'data')
}

function dataFile(): string {
  return join(dataDir(), 'library.json')
}

let cache: AppData | null = null

function load(): AppData {
  if (cache) return cache
  try {
    const file = dataFile()
    if (existsSync(file)) {
      const raw = JSON.parse(readFileSync(file, 'utf-8'))
      const migrated = migrate(raw)
      cache = migrated
      // 老数据升级后立即写回，避免每次启动都做一遍迁移
      if (raw?.version !== DATA_VERSION) {
        persist()
        console.log(`[store] 数据已升级到 v${DATA_VERSION}`)
      }
      return cache
    }
  } catch (err) {
    console.error('[store] 读取数据失败，使用空数据:', err)
  }
  cache = emptyData()
  return cache
}

/** 原子写入：先写临时文件再 rename，避免写入中断损坏数据 */
function persist(): void {
  if (!cache) return
  const dir = dataDir()
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  const target = dataFile()
  const tmp = `${target}.tmp`
  writeFileSync(tmp, JSON.stringify(cache, null, 2), 'utf-8')
  renameSync(tmp, target)
}

export const store = {
  get(): AppData {
    return load()
  },

  mutate<T>(fn: (data: AppData) => T): T {
    const data = load()
    const result = fn(data)
    persist()
    return result
  },

  /** 强制从磁盘重新读取（用于导入外部数据后刷新） */
  reload(): AppData {
    cache = null
    return load()
  }
}
