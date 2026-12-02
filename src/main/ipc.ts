import { ipcMain, dialog, shell, clipboard, BrowserWindow } from 'electron'
import { writeFile } from 'fs/promises'
import { existsSync, mkdirSync } from 'fs'
import { join } from 'path'
import { app } from 'electron'
import { randomUUID } from 'crypto'
import { store } from './store'
import { createBook, createPaperBook, createWebBook, formatOf } from './book'
import { parseBook } from './parser'
import { openWithSystem } from './opener'
import { fetchWebMeta } from './web-meta'
import { readCover, removeCover, saveCover } from './covers'
import {
  readNoteImage,
  removeNoteImage,
  saveNoteImage,
  saveNoteImageFromDataUrl
} from './note-images'
import { resolvePercent } from '../shared/progress'
import {
  getWindowState,
  setAlwaysOnTop,
  setCompact
} from './window'
import type { BookMeta, Chapter, Note, NotePosition, ProgressRecord, ReadingStatus, Tag } from '../shared/types'

const TAG_COLORS = ['#0a84ff', '#30d158', '#ff9f0a', '#ff453a', '#bf5af2', '#64d2ff', '#ff375f']

function requireBook(id: string) {
  const book = store.get().books.find((b) => b.id === id)
  if (!book) throw new Error('书籍不存在')
  return book
}

/**
 * 渲染层需要封面 data URL；存储层存的是缓存文件路径。
 *
 * 读不到缓存时返回 undefined —— 绝对不能把存储用的相对路径
 * （covers/xxx.img）塞回去：渲染层会把它当 <img src> 解析成
 * file:///.../out/renderer/covers/xxx.img，404 之后
 * 露出 .cover-wrap 的黑底，看起来像"封面坏了"。
 * 没有封面就显示占位符，比坏图好看。
 */
function withCover<T extends { cover?: string }>(book: T): T {
  if (!book.cover) return book
  const dataUrl = readCover(book.cover)
  if (!dataUrl) {
    return { ...book, cover: undefined }
  }
  return { ...book, cover: dataUrl }
}

export function registerIpc(): void {
  // ---- 书籍 ----
  ipcMain.handle('books:list', () => {
    // 读取列表时把封面路径还原成 data URL 供渲染层直接显示
    const data = store.get()
    return {
      ...data,
      books: data.books.map((b) => withNoteImages(withCover(b)))
    }
  })

  ipcMain.handle('books:add', async (_e, filePath: string) => {
    const format = formatOf(filePath)
    if (!format) throw new Error('仅支持 PDF、EPUB 和 TXT 文件')
    // 重复添加检查
    const existing = store.get().books.find((b) => b.filePath === filePath)
    if (existing) throw new Error('这本书已经在书架中了')

    const parsed = await parseBook(filePath)
    const book = createBook(filePath, parsed)
    // 封面落盘缓存，避免把大图塞进 JSON
    if (book.cover?.startsWith('data:')) {
      book.cover = await saveCover(filePath, book.cover)
    }
    store.mutate((data) => {
      data.books.push(book)
    })
    return withNoteImages(withCover(book))
  })

  // ---- 纸质书 ----
  ipcMain.handle('books:addPaper', (_e, title: string, author?: string) => {
    const trimmed = title.trim()
    if (!trimmed) throw new Error('书名不能为空')
    const book = createPaperBook(trimmed, author)
    store.mutate((data) => {
      data.books.push(book)
    })
    return withNoteImages(withCover(book))
  })

  // ---- 网课 / 网站 ----
  ipcMain.handle('books:fetchWebMeta', async (_e, url: string) => {
    const trimmed = url.trim()
    if (!trimmed) throw new Error('网址不能为空')
    if (!/^https?:\/\//i.test(trimmed)) throw new Error('请输入以 http:// 或 https:// 开头的网址')
    const meta = await fetchWebMeta(trimmed)
    return meta
  })

  ipcMain.handle('books:addWeb', (_e, url: string, title: string) => {
    const trimmedUrl = url.trim()
    const trimmedTitle = title.trim()
    if (!trimmedUrl) throw new Error('网址不能为空')
    if (!trimmedTitle) throw new Error('标题不能为空')

    // 同一个网址不重复添加
    const existing = store.get().books.find((b) => b.url === trimmedUrl)
    if (existing) throw new Error('这个网址已经在列表里了')

    const book = createWebBook(trimmedUrl, trimmedTitle)
    store.mutate((data) => {
      data.books.push(book)
    })
    return withNoteImages(withCover(book))
  })

  /** 网课的封面：抓下来的图存到缓存目录 */
  ipcMain.handle('books:setWebCover', async (_e, id: string, imageUrl: string) => {
    const book = requireBook(id)
    if (!book.url) throw new Error('这不是网课条目')
    const dataUrl = await downloadImage(imageUrl)
    if (!dataUrl) throw new Error('封面下载失败')
    const saved = await saveCover(book.url, dataUrl)
    store.mutate((d) => {
      const b = d.books.find((x) => x.id === id)
      if (b) {
        if (b.cover) removeCover(b.cover)
        b.cover = saved
        b.updatedAt = new Date().toISOString()
      }
    })
    return withNoteImages(withCover(requireBook(id)))
  })

  /** 用默认浏览器打开网课网址 */
  ipcMain.handle('books:openUrl', async (_e, id: string) => {
    const book = requireBook(id)
    if (!book.url) throw new Error('这个条目没有网址')
    await shell.openExternal(book.url)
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
      return withNoteImages(withCover(book))
    })
  })

  ipcMain.handle('books:updateProgress', (_e, id: string, patch: Partial<ProgressRecord>) => {
    return store.mutate((data) => {
      const book = data.books.find((b) => b.id === id)
      if (!book) throw new Error('书籍不存在')

      const next: ProgressRecord = { ...book.progress, ...patch }

      // 百分比夹在 0-100
      next.percent = Math.max(0, Math.min(100, Math.round(next.percent * 10) / 10))

      // 记录章节标题快照（自填章节优先）
      const custom = next.customChapter?.trim()
      if (custom) {
        next.chapterTitle = custom
      } else if (next.chapterIndex >= 0 && next.chapterIndex < book.meta.chapters.length) {
        next.chapterTitle = book.meta.chapters[next.chapterIndex].title
      }

      // 渲染层已经算好并传了 percent，这里不覆盖它，
      // 否则手动拖动的进度条会被页码反推的值盖掉。
      if (patch.percent === undefined) {
        next.percent = resolvePercent(next, book.meta.totalPages)
      }

      book.progress = next
      book.updatedAt = new Date().toISOString()
      return withNoteImages(withCover(book))
    })
  })

  /** 改网课的进度单位（集 / 章 / 分钟…） */
  ipcMain.handle('books:updateUnit', (_e, id: string, unit: string) => {
    return store.mutate((data) => {
      const book = data.books.find((b) => b.id === id)
      if (!book) throw new Error('条目不存在')
      book.progressUnit = unit.trim() || undefined
      book.updatedAt = new Date().toISOString()
      return withNoteImages(withCover(book))
    })
  })
  ipcMain.handle('books:updateStatus', (_e, id: string, status: ReadingStatus) => {
    return store.mutate((data) => {
      const book = data.books.find((b) => b.id === id)
      if (!book) throw new Error('书籍不存在')
      book.status = status
      book.updatedAt = new Date().toISOString()
      return withNoteImages(withCover(book))
    })
  })

  ipcMain.handle('books:setTags', (_e, id: string, tagIds: string[]) => {
    return store.mutate((data) => {
      const book = data.books.find((b) => b.id === id)
      if (!book) throw new Error('书籍不存在')
      book.tagIds = [...new Set(tagIds)]
      book.updatedAt = new Date().toISOString()
      return withNoteImages(withCover(book))
    })
  })

  ipcMain.handle('books:reveal', (_e, id: string) => {
    const book = requireBook(id)
    if (!book.filePath) {
      // 网课没有文件，直接打开网址
      if (book.url) {
        void shell.openExternal(book.url)
        return
      }
      throw new Error('这个条目没有文件')
    }
    shell.showItemInFolder(book.filePath)
  })

  // ---- 笔记 ----
  /**
   * 把笔记里的图片路径还原成 data URL，供渲染层直接显示。
   * 存储层存的是缓存文件路径。
   */
  function withNoteImages<T extends { notes?: Note[] }>(book: T): T {
    if (!book.notes?.length) return book
    return {
      ...book,
      notes: book.notes.map((n) =>
        n.images?.length
          ? { ...n, images: n.images.map((p) => readNoteImage(p) ?? p) }
          : n
      )
    }
  }

  /** 把位置信息落成笔记上的字段 */
  function applyLocation(note: Note, loc: NotePosition, chapters: Chapter[]): void {
    const custom = loc.customChapter?.trim()
    if (custom) {
      note.chapterTitle = custom
      note.chapterIndex = -1
    } else if (
      typeof loc.chapterIndex === 'number' &&
      loc.chapterIndex >= 0 &&
      loc.chapterIndex < chapters.length
    ) {
      note.chapterIndex = loc.chapterIndex
      note.chapterTitle = chapters[loc.chapterIndex].title
    } else {
      note.chapterIndex = -1
      note.chapterTitle = undefined
    }
  }

  /**
   * 归一化图片列表：data URL 落盘成缓存文件，只留相对路径。
   * 渲染层读到的图片是 data URL（为了直接显示），
   * 如果原样存回 JSON 会让数据文件膨胀到几 MB。
   *
   * 存相对路径（相对于数据目录）而不是绝对路径，
   * 这样数据目录整个拷到别的电脑也能用。
   */
  function normalizeImages(images?: string[]): string[] | undefined {
    if (!images) return undefined
    const out: string[] = []
    for (const p of images) {
      if (!p) continue
      if (p.startsWith('data:')) {
        try {
          out.push(saveNoteImageFromDataUrl(p))
        } catch {
          // 跳过无法识别的数据
        }
      } else {
        out.push(p)
      }
    }
    return out
  }

  ipcMain.handle(
    'notes:add',
    (
      _e,
      bookId: string,
      text: string,
      location?: NotePosition,
      images?: string[]
    ) => {
      const trimmed = text.trim()
      const imgs = normalizeImages(images)
      if (!trimmed && !imgs?.length) throw new Error('笔记内容不能为空')
      return store.mutate((data) => {
        const book = data.books.find((b) => b.id === bookId)
        if (!book) throw new Error('书籍不存在')
        const now = new Date().toISOString()
        const note: Note = {
          id: randomUUID(),
          text: trimmed,
          createdAt: now,
          updatedAt: now,
          chapterIndex: -1,
          chapterTitle: undefined
        }
        // 没传位置时，默认用当前阅读进度
        const loc: NotePosition = location ?? {
          chapterIndex: book.progress.chapterIndex,
          customChapter: book.progress.customChapter
        }
        applyLocation(note, loc, book.meta.chapters)
        if (imgs?.length) note.images = imgs
        book.notes.unshift(note)
        // 记住这次用的位置，下次写笔记时默认填上
        book.lastNotePosition = {
          chapterIndex: loc.chapterIndex ?? -1,
          customChapter: loc.customChapter?.trim() || undefined
        }
        book.updatedAt = now
        return withNoteImages(withCover(book))
      })
    }
  )

  ipcMain.handle(
    'notes:update',
    (
      _e,
      bookId: string,
      noteId: string,
      text: string,
      location?: NotePosition,
      images?: string[]
    ) => {
      const trimmed = text.trim()
      const imgs = normalizeImages(images)
      if (!trimmed && !imgs?.length) throw new Error('笔记内容不能为空')
      return store.mutate((data) => {
        const book = data.books.find((b) => b.id === bookId)
        if (!book) throw new Error('书籍不存在')
        const note = book.notes.find((n) => n.id === noteId)
        if (!note) throw new Error('笔记不存在')
        note.text = trimmed
        if (location) {
          applyLocation(note, location, book.meta.chapters)
          book.lastNotePosition = {
            chapterIndex: location.chapterIndex ?? -1,
            customChapter: location.customChapter?.trim() || undefined
          }
        }
        if (imgs) note.images = imgs
        note.updatedAt = new Date().toISOString()
        book.updatedAt = note.updatedAt
        return withNoteImages(withCover(book))
      })
    }
  )

  ipcMain.handle('notes:remove', (_e, bookId: string, noteId: string) => {
    return store.mutate((data) => {
      const book = data.books.find((b) => b.id === bookId)
      if (!book) throw new Error('书籍不存在')
      const note = book.notes.find((n) => n.id === noteId)
      // 删笔记时把缓存的图片一并清掉
      for (const p of note?.images ?? []) removeNoteImage(p)
      book.notes = book.notes.filter((n) => n.id !== noteId)
      book.updatedAt = new Date().toISOString()
      return withNoteImages(withCover(book))
    })
  })

  /**
   * 拖拽排序后保存某个章节组内笔记的顺序。
   * 只影响这个章节组，其他组不受影响。
   */
  ipcMain.handle('notes:reorder', (_e, bookId: string, orderedIds: string[]) => {
    return store.mutate((data) => {
      const book = data.books.find((b) => b.id === bookId)
      if (!book) throw new Error('书籍不存在')
      const valid = new Set(book.notes.map((n) => n.id))
      const ids = orderedIds.filter((id) => valid.has(id))
      // 按新顺序写回 sortOrder
      ids.forEach((id, i) => {
        const note = book.notes.find((n) => n.id === id)!
        note.sortOrder = i
      })
      book.updatedAt = new Date().toISOString()
      return withNoteImages(withCover(book))
    })
  })

  // ---- 笔记图片 ----
  /** 从硬盘选图片，拷贝到缓存目录，返回相对路径列表 */
  ipcMain.handle('notes:pickImages', async (_e): Promise<string[]> => {
    const result = await dialog.showOpenDialog({
      title: '选择图片',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'] }]
    })
    if (result.canceled || !result.filePaths.length) return []
    return result.filePaths.map((p) => saveNoteImage(p))
  })

  /**
   * 保存粘贴进来的图片（data URL），返回相对路径。
   * 渲染层拿到剪贴板或拖拽文件里的图片数据后调用这里。
   */
  ipcMain.handle('notes:saveImage', (_e, dataUrl: string): string => {
    return saveNoteImageFromDataUrl(dataUrl)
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
      data.tagOrder = data.tagOrder.filter((tid) => tid !== id)
      // 同时从书籍上摘掉这个标签
      for (const book of data.books) {
        book.tagIds = book.tagIds.filter((tid) => tid !== id)
      }
    })
  })

  /** 拖拽排序后保存标签顺序 */
  ipcMain.handle('tags:reorder', (_e, orderedIds: string[]) => {
    store.mutate((data) => {
      const valid = new Set(data.tags.map((t) => t.id))
      const next = orderedIds.filter((id) => valid.has(id))
      // 把漏掉的标签补到末尾
      for (const t of data.tags) {
        if (!next.includes(t.id)) next.push(t.id)
      }
      data.tagOrder = next
    })
  })

  /**
   * 拖拽排序后保存笔记汇总页的书籍顺序。
   * 只影响汇总页左侧列表，不动主界面的书籍排序。
   */
  ipcMain.handle('notes:reorderBooks', (_e, orderedIds: string[]) => {
    store.mutate((data) => {
      const valid = new Set(data.books.map((b) => b.id))
      const next = orderedIds.filter((id) => valid.has(id))
      // 把漏掉的书补到末尾
      for (const b of data.books) {
        if (!next.includes(b.id)) next.push(b.id)
      }
      data.notesBookOrder = next
    })
  })

  // ---- 元数据 ----
  ipcMain.handle('meta:parse', async (_e, filePath: string) => parseBook(filePath))

  ipcMain.handle('meta:pickFile', async () => {
    const result = await dialog.showOpenDialog({
      title: '选择电子书文件',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '电子书', extensions: ['pdf', 'epub', 'txt'] },
        { name: '所有文件', extensions: ['*'] }
      ]
    })
    if (result.canceled || result.filePaths.length === 0) return null
    return result.filePaths[0]
  })

  // ---- 日志 ----
  /**
   * 打开日志文件夹。
   * 打包成 exe 之后没有控制台，出问题时用户靠这个找到日志。
   */
  ipcMain.handle('log:openFolder', async () => {
    const dir = join(app.getPath('userData'), 'logs')
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
    const err = await shell.openPath(dir)
    if (err) throw new Error(err)
    return dir
  })

  // ---- 用外部阅读器打开 ----
  /**
   * 用系统默认程序打开文件。
   * 和在访达 / 资源管理器里双击文件的行为一致，
   * 用户把某类型关联到 WPS，这里就用 WPS 打开。
   */
  ipcMain.handle('open:withSystem', async (_e, id: string) => {
    const book = requireBook(id)
    if (!book.filePath) {
      throw new Error('这个条目没有本地文件，请用「打开网页」')
    }
    await openWithSystem(book.filePath)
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
  ipcMain.handle('app:exportData', async () => {    const result = await dialog.showSaveDialog({
      title: '导出书架数据',
      defaultPath: join(app.getPath('desktop'), `进度记录-${new Date().toISOString().slice(0, 10)}.json`),
      filters: [{ name: 'JSON', extensions: ['json'] }]
    })
    if (result.canceled || !result.filePath) return null
    await writeFile(result.filePath, JSON.stringify(store.get(), null, 2), 'utf-8')
    return result.filePath
  })

  /**
   * 主进程版本号。
   * 渲染层启动时读一下，如果对不上就提示「重启应用」——
   * 避免改了代码但忘了重启，调用新接口时只报一句
   * "No handler registered" 那种看不懂的错。
   */
  ipcMain.handle('app:version', () => app.getVersion())

  /** 宿主平台，渲染层用来适配「访达 / 资源管理器」这类文案 */
  ipcMain.handle('app:platform', () => process.platform)

  /**
   * 复制文本到系统剪贴板。
   *
   * 用主进程的 clipboard 而不是渲染层的 navigator.clipboard：
   * 后者要求窗口有焦点 + 用户手势，在某些情况下会静默失败。
   */
  ipcMain.handle('app:copyText', (_e, text: string) => {
    clipboard.writeText(String(text ?? ''))
    return true
  })

  // ---- 窗口状态（置顶 / 窄栏笔记模式） ----
  ipcMain.handle('window:getState', () => getWindowState())

  /** 切换置顶：置顶后切到别的应用阅读，工具窗口仍然浮在上面 */
  ipcMain.handle('window:setAlwaysOnTop', (e, enabled: boolean) => {
    return setAlwaysOnTop(BrowserWindow.fromWebContents(e.sender), Boolean(enabled))
  })

  /** 切换窄栏模式：把窗口缩到只够显示详情栏，不挡阅读页面 */
  ipcMain.handle('window:setCompact', (e, enabled: boolean) => {
    return setCompact(BrowserWindow.fromWebContents(e.sender), Boolean(enabled))
  })
}

/**
 * 下载图片并转成 data URL。
 * 用于抓网课封面。失败返回 null，不抛错 —— 封面不是必须的。
 */
async function downloadImage(url: string): Promise<string | null> {
  try {
    const { request } = await import('http')
    const { request: httpsRequest } = await import('https')
    const parsed = new URL(url)
    const isHttps = parsed.protocol === 'https:'

    return await new Promise<string | null>((resolve) => {
      let settled = false
      const finish = (v: string | null) => {
        if (settled) return
        settled = true
        resolve(v)
      }

      const req = (isHttps ? httpsRequest : request)(
        url,
        {
          method: 'GET',
          timeout: 15000,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
          }
        },
        (res) => {
          // 跟随一次跳转
          if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            res.resume()
            const next = new URL(res.headers.location, url).toString()
            downloadImage(next).then(finish)
            return
          }
          if (res.statusCode !== 200) {
            res.resume()
            finish(null)
            return
          }
          const chunks: Buffer[] = []
          res.on('data', (c: Buffer) => chunks.push(c))
          res.on('end', () => {
            const buf = Buffer.concat(chunks)
            if (!buf.length) {
              finish(null)
              return
            }
            const type = String(res.headers['content-type'] ?? 'image/jpeg')
            finish(`data:${type};base64,${buf.toString('base64')}`)
          })
          res.on('error', () => finish(null))
        }
      )
      req.on('timeout', () => {
        req.destroy()
        finish(null)
      })
      req.on('error', () => finish(null))
    })
  } catch {
    return null
  }
}
