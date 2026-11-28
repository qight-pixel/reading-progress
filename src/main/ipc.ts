import { ipcMain, dialog, shell } from 'electron'
import { writeFile } from 'fs/promises'
import { join } from 'path'
import { app } from 'electron'
import { randomUUID } from 'crypto'
import { store } from './store'
import { createBook, formatOf } from './book'
import { parseBook } from './parser'
import { openWithReader, readerSupports } from './opener'
import { readCover, removeCover, saveCover } from './covers'
import type { BookMeta, ProgressRecord, ReadingStatus, Tag } from '../shared/types'
import type { ReaderKind } from '../shared/api'

const TAG_COLORS = ['#0a84ff', '#30d158', '#ff9f0a', '#ff453a', '#bf5af2', '#64d2ff', '#ff375f']

function requireBook(id: string) {
  const book = store.get().books.find((b) => b.id === id)
  if (!book) throw new Error('书籍不存在')
  return book
}

/** 渲染层需要封面 data URL；存储层存的是缓存文件路径 */
function withCover<T extends { cover?: string }>(book: T): T {
  if (!book.cover) return book
  return { ...book, cover: readCover(book.cover) ?? book.cover }
}

export function registerIpc(): void {
  // ---- 书籍 ----
  ipcMain.handle('books:list', () => {
    // 读取列表时把封面路径还原成 data URL 供渲染层直接显示
    const data = store.get()
    return {
      ...data,
      books: data.books.map(withCover)
    }
  })

  ipcMain.handle('books:add', async (_e, filePath: string) => {
    const format = formatOf(filePath)
    if (!format) throw new Error('仅支持 PDF 和 EPUB 文件')
    // 重复添加检查
    const existing = store.get().books.find((b) => b.filePath === filePath)
    if (existing) throw new Error('这本书已经在书架中了')

    const parsed = await parseBook(filePath)
    const book = createBook(filePath, parsed)
    // 封面落盘缓存，避免把大图塞进 JSON
    if (book.cover?.startsWith('data:')) {
      book.cover = saveCover(filePath, book.cover)
    }
    store.mutate((data) => {
      data.books.push(book)
    })
    return withCover(book)
  })

  ipcMain.handle('books:remove', (_e, id: string) => {
    store.mutate((data) => {
      const book = data.books.find((b) => b.id === id)
      if (book?.cover) removeCover(book.cover)
      data.books = data.books.filter((b) => b.id !== id)
    })
  })

  ipcMain.handle('books:updateMeta', (_e, id: string, patch: Partial<BookMeta>) => {
    return store.mutate((data) => {
      const book = data.books.find((b) => b.id === id)
      if (!book) throw new Error('书籍不存在')
      book.meta = { ...book.meta, ...patch }
      book.updatedAt = new Date().toISOString()
      return withCover(book)
    })
  })

  ipcMain.handle('books:updateProgress', (_e, id: string, patch: Partial<ProgressRecord>) => {
    return store.mutate((data) => {
      const book = data.books.find((b) => b.id === id)
      if (!book) throw new Error('书籍不存在')
      const next = { ...book.progress, ...patch }
      // 百分比夹在 0-100
      next.percent = Math.max(0, Math.min(100, Math.round(next.percent * 10) / 10))
      // 记录章节标题快照
      if (next.chapterIndex >= 0 && next.chapterIndex < book.meta.chapters.length) {
        next.chapterTitle = book.meta.chapters[next.chapterIndex].title
      }
      book.progress = next
      book.updatedAt = new Date().toISOString()
      return withCover(book)
    })
  })

  ipcMain.handle('books:updateStatus', (_e, id: string, status: ReadingStatus) => {
    return store.mutate((data) => {
      const book = data.books.find((b) => b.id === id)
      if (!book) throw new Error('书籍不存在')
      book.status = status
      book.updatedAt = new Date().toISOString()
      return withCover(book)
    })
  })

  ipcMain.handle('books:setTags', (_e, id: string, tagIds: string[]) => {
    return store.mutate((data) => {
      const book = data.books.find((b) => b.id === id)
      if (!book) throw new Error('书籍不存在')
      book.tagIds = [...new Set(tagIds)]
      book.updatedAt = new Date().toISOString()
      return withCover(book)
    })
  })

  ipcMain.handle('books:reveal', (_e, id: string) => {
    const book = requireBook(id)
    shell.showItemInFolder(book.filePath)
  })

  // ---- 标签 ----
  ipcMain.handle('tags:create', (_e, name: string, color?: string) => {
    const tag: Tag = {
      id: randomUUID(),
      name: name.trim() || '新标签',
      color: color ?? TAG_COLORS[Math.floor(Math.random() * TAG_COLORS.length)]
    }
    store.mutate((data) => {
      data.tags.push(tag)
    })
    return tag
  })

  ipcMain.handle('tags:rename', (_e, id: string, name: string) => {
    return store.mutate((data) => {
      const tag = data.tags.find((t) => t.id === id)
      if (!tag) throw new Error('标签不存在')
      tag.name = name.trim() || tag.name
      return tag
    })
  })

  ipcMain.handle('tags:remove', (_e, id: string) => {
    store.mutate((data) => {
      data.tags = data.tags.filter((t) => t.id !== id)
      // 同时从书籍上摘掉这个标签
      for (const book of data.books) {
        book.tagIds = book.tagIds.filter((tid) => tid !== id)
      }
    })
  })

  // ---- 元数据 ----
  ipcMain.handle('meta:parse', async (_e, filePath: string) => parseBook(filePath))

  ipcMain.handle('meta:pickFile', async () => {
    const result = await dialog.showOpenDialog({
      title: '选择电子书文件',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '电子书', extensions: ['pdf', 'epub'] },
        { name: '所有文件', extensions: ['*'] }
      ]
    })
    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0]
  })

  // ---- 用外部阅读器打开 ----
  ipcMain.handle('open:withReader', async (_e, id: string, reader: ReaderKind) => {
    const book = requireBook(id)
    if (!readerSupports(reader, book.filePath)) {
      throw new Error(`${reader} 不支持这个文件类型`)
    }
    await openWithReader(book.filePath, reader)
    // 打开即视为「开始阅读」，更新最后阅读时间
    store.mutate((data) => {
      const b = data.books.find((x) => x.id === id)
      if (b) {
        b.progress.lastReadAt = new Date().toISOString()
        if (b.status === 'want') b.status = 'reading'
        b.updatedAt = new Date().toISOString()
      }
    })
  })

  // ---- 导出数据 ----
  ipcMain.handle('app:exportData', async () => {
    const result = await dialog.showSaveDialog({
      title: '导出书架数据',
      defaultPath: join(app.getPath('desktop'), `阅读进度-${new Date().toISOString().slice(0, 10)}.json`),
      filters: [{ name: 'JSON', extensions: ['json'] }]
    })
    if (result.canceled || !result.filePath) return null
    await writeFile(result.filePath, JSON.stringify(store.get(), null, 2), 'utf-8')
    return result.filePath
  })
}
