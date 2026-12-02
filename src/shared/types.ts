/** 书籍格式 */
export type BookFormat = 'pdf' | 'epub' | 'txt'

/**
 * 条目的种类。
 * - ebook：有本地文件的电子书（PDF / EPUB / TXT）
 * - paper：纸质书，没有文件，只记页码
 * - web：网课 / 网站视频，记「已看 / 总量」
 */
export type BookKind = 'ebook' | 'paper' | 'web'
export const BOOK_KINDS: BookKind[] = ['ebook', 'paper', 'web']

export const KIND_LABELS: Record<BookKind, string> = {
  ebook: '电子书',
  paper: '纸质书',
  web: '网址'
}

/** 状态标签 */
export type ReadingStatus = 'want' | 'reading' | 'paused' | 'finished' | 'dropped'

export const READING_STATUSES: ReadingStatus[] = [
  'want',
  'reading',
  'paused',
  'finished',
  'dropped'
]

export const STATUS_LABELS: Record<ReadingStatus, string> = {
  want: '待开始',
  reading: '进行中',
  paused: '搁置中',
  finished: '已完成',
  dropped: '需回顾'
}

export const STATUS_COLORS: Record<ReadingStatus, string> = {
  want: '#ff453a',
  reading: '#0a84ff',
  paused: '#ff9f0a',
  finished: '#30d158',
  dropped: '#8e8e93'
}

/** 章节（目录项） */
export interface Chapter {
  /** 标题 */
  title: string
  /** 页码（PDF，1-based）；EPUB 中为 spine 序号（0-based） */
  page?: number
  /** EPUB 内部资源路径 */
  href?: string
}

/** 书籍元数据（可从文件解析，也允许手动修改） */
export interface BookMeta {
  title: string
  author: string
  /** 章节数 / PDF 总页数 */
  totalPages?: number
  chapters: Chapter[]
}
/** 阅读进度记录 */
export interface ProgressRecord {
  /** 进度百分比 0-100 */
  percent: number
  /** 当前所在章节索引（对应 chapters 数组下标，-1 表示未知） */
  chapterIndex: number
  /** 当前章节标题的冗余快照，章节列表变动时仍可显示 */
  chapterTitle?: string
  /** 用户自填的章节名（覆盖目录章节，用于目录不准或无目录时） */
  customChapter?: string
  /** 当前页码 */
  page?: number
  /**
   * 网课专用：已看 / 总量。
   * 比如「已看 12 集，共 40 集」，单位存在 book.progressUnit。
   */
  current?: number
  /** 网课专用：总量 */
  total?: number
  /** 上次阅读时间 ISO 字符串 */
  lastReadAt?: string
  /** 阅读时长累计（秒） */
  secondsSpent?: number
}

/** 一条笔记 */
export interface Note {
  id: string
  /** 笔记内容 */
  text: string
  /** 创建时间 ISO 字符串 */
  createdAt: string
  /** 修改时间 ISO 字符串 */
  updatedAt: string
  /**
   * 这条笔记所在的位置（独立于书籍进度，不会随阅读进度变化）。
   * chapterIndex 对应 chapters 下标，-1 表示未指定目录章节。
   */
  chapterIndex: number
  /** 位置标题快照（自填章节名或目录章节名） */
  chapterTitle?: string
  /**
   * 笔记里贴的图片。存的是应用缓存目录里的相对路径
   * （比如 note-images/abc.png），不是原始图片的位置 ——
   * 原始图片移动或删除也不会丢；数据目录整个拷走也能用。
   */
  images?: string[]
  /**
   * 同一章节组内的手动排序序号。
   * 数字小的排前面；没设置（undefined）的排在有设置的前面，
   * 同一组内保持时间倒序。
   */
  sortOrder?: number
}

/** 笔记的位置（自填章节名 + 目录章节下标） */
export interface NotePosition {
  /** 目录章节下标，-1 表示未指定 */
  chapterIndex: number
  /** 自填章节名（有值时优先于 chapterIndex） */
  customChapter?: string
}

/** 自定义标签 */
export interface Tag {
  id: string
  name: string
  color: string
}

/** 一本书的完整记录 */
export interface Book {
  id: string
  /** 条目种类：电子书 / 纸质书 / 网课 */
  kind: BookKind
  /**
   * 绝对路径，指向用户自己电脑上的文件（不拷贝文件）。
   * 纸质书和网课没有文件，这个字段为空。
   */
  filePath?: string
  /** 文件格式；纸质书和网课没有文件，为空 */
  format?: BookFormat
  meta: BookMeta
  progress: ProgressRecord
  status: ReadingStatus
  /** 用户自定义标签 id 列表 */
  tagIds: string[]
  /** 笔记 */
  notes: Note[]
  /**
   * 上次写笔记时用的位置。下次写笔记时默认用它，
   * 免得每条都要重新填。
   */
  lastNotePosition?: NotePosition
  /** 封面图片的 data URL，或指向应用缓存的图片文件名 */
  cover?: string
  addedAt: string
  updatedAt: string
  /**
   * 网课专用：网址。
   */
  url?: string
  /**
   * 网课专用：进度的单位（比如「集」「章」「分钟」）。
   * 只存一个字符串，方便自己写。
   */
  progressUnit?: string
}

/** 全局数据 */
export interface AppData {
  version: number
  books: Book[]
  tags: Tag[]
  /** 标签的显示顺序（存 id 列表；未收录的标签排在后面） */
  tagOrder: string[]
  /**
   * 笔记汇总页左侧书籍列表的拖拽顺序（存 id 列表）。
   * 只影响汇总页，不影响主界面的书籍排序。
   */
  notesBookOrder: string[]
}

/** 解析出的元数据 */
export interface ParsedMeta {
  format: BookFormat
  title: string
  author: string
  totalPages?: number
  chapters: Chapter[]
  cover?: string
}
