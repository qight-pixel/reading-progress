import type {
  AppData,
  Book,
  BookKind,
  BookMeta,
  Chapter,
  BookFormat,
  Note,
  NotePosition,
  ParsedMeta,
  ProgressRecord,
  ReadingStatus,
  Tag
} from './types'

/** 抓网页得到的元信息 */
export interface WebMeta {
  title?: string
  author?: string
  cover?: string
}

/** preload 暴露到渲染进程的 API */
export interface ReadingApi {
  books: {
    list(): Promise<AppData>
    add(filePath: string): Promise<Book>
    /** 添加纸质书（没有文件，只记页码） */
    addPaper(title: string, author?: string): Promise<Book>
    /** 抓网页的标题 / 作者 / 封面 */
    fetchWebMeta(url: string): Promise<WebMeta>
    /** 添加网课条目 */
    addWeb(url: string, title: string): Promise<Book>
    /** 给网课设置封面（图片网址） */
    setWebCover(id: string, imageUrl: string): Promise<Book>
    /** 用默认浏览器打开网课网址 */
    openUrl(id: string): Promise<void>
    remove(id: string): Promise<void>
    updateMeta(id: string, patch: Partial<BookMeta>): Promise<Book>
    updateProgress(id: string, patch: Partial<ProgressRecord>): Promise<Book>
    /** 改网课的进度单位（集 / 章 / 分钟…） */
    updateUnit(id: string, unit: string): Promise<Book>
    updateStatus(id: string, status: ReadingStatus): Promise<Book>
    setTags(id: string, tagIds: string[]): Promise<Book>
    reveal(id: string): Promise<void>
  }
  notes: {
    add(
      bookId: string,
      text: string,
      location?: NotePosition,
      images?: string[]
    ): Promise<Book>
    update(
      bookId: string,
      noteId: string,
      text: string,
      location?: NotePosition,
      images?: string[]
    ): Promise<Book>
    remove(bookId: string, noteId: string): Promise<Book>
    /** 保存笔记汇总页左侧书籍列表的拖拽顺序 */
    reorderBooks(orderedIds: string[]): Promise<void>
    /** 保存某个章节组内笔记的拖拽顺序 */
    reorder(bookId: string, orderedIds: string[]): Promise<Book>
    /** 选图片文件，拷贝到缓存目录，返回相对路径 */
    pickImages(): Promise<string[]>
    /** 保存粘贴进来的图片（data URL），返回相对路径 */
    saveImage(dataUrl: string): Promise<string>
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
    /** 用系统默认程序打开文件（和双击文件的行为一致） */
    withSystem(id: string): Promise<void>
  }
  log: {
    /** 打开日志文件夹（打包后没有控制台，出问题看日志用） */
    openFolder(): Promise<string>
  }
  app: {
    exportData(): Promise<string | null>
    /** 主进程版本号。渲染层用来发现「跑的是旧版本」 */
    version(): Promise<string>
    /** 复制文本到系统剪贴板 */
    copyText(text: string): Promise<boolean>
    /** 宿主平台（'darwin' | 'win32' | 'linux'），用来适配文案 */
    platform(): Promise<string>
  }
  /** 窗口状态：置顶 / 窄栏笔记模式 */
  window: {
    /** 读取当前状态 */
    getState(): Promise<WindowState>
    /** 切换置顶 */
    setAlwaysOnTop(enabled: boolean): Promise<boolean>
    /** 切换窄栏模式 */
    setCompact(enabled: boolean): Promise<boolean>
  }
}

/** 窗口状态 */
export interface WindowState {
  /** 是否置顶 */
  alwaysOnTop: boolean
  /** 是否窄栏（笔记）模式 */
  compact: boolean
}

export type {
  AppData,
  Book,
  BookKind,
  BookMeta,
  Chapter,
  BookFormat,
  Note,
  NotePosition,
  ParsedMeta,
  ProgressRecord,
  ReadingStatus,
  Tag
}
