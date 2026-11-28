import type {
  AppData,
  Book,
  BookMeta,
  Chapter,
  BookFormat,
  Note,
  NotePosition,
  ParsedMeta,
  PercentMode,
  ProgressRecord,
  ReadingStatus,
  Tag
} from './types'

export type ReaderKind = 'books' | 'wps' | 'preview'

/** preload 暴露到渲染进程的 API */
export interface ReadingApi {
  books: {
    list(): Promise<AppData>
    add(filePath: string): Promise<Book>
    remove(id: string): Promise<void>
    updateMeta(id: string, patch: Partial<BookMeta>): Promise<Book>
    updateProgress(id: string, patch: Partial<ProgressRecord>): Promise<Book>
    updateStatus(id: string, status: ReadingStatus): Promise<Book>
    setTags(id: string, tagIds: string[]): Promise<Book>
    reveal(id: string): Promise<void>
  }
  notes: {
    add(bookId: string, text: string, location?: NotePosition): Promise<Book>
    update(
      bookId: string,
      noteId: string,
      text: string,
      location?: NotePosition
    ): Promise<Book>
    remove(bookId: string, noteId: string): Promise<Book>
    /** 保存笔记汇总页左侧书籍列表的拖拽顺序 */
    reorderBooks(orderedIds: string[]): Promise<void>
  }
  tags: {
    create(name: string, color?: string): Promise<Tag>
    rename(id: string, name: string): Promise<Tag>
    remove(id: string): Promise<void>
    /** 保存标签显示顺序 */
    reorder(orderedIds: string[]): Promise<void>
  }
  meta: {
    parse(filePath: string): Promise<ParsedMeta>
    pickFile(): Promise<string | null>
  }
  open: {
    withReader(id: string, reader: ReaderKind): Promise<void>
  }
  app: {
    exportData(): Promise<string | null>
  }
}

export type {
  AppData,
  Book,
  BookMeta,
  Chapter,
  BookFormat,
  Note,
  NotePosition,
  ParsedMeta,
  PercentMode,
  ProgressRecord,
  ReadingStatus,
  Tag
}
