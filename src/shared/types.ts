/** 书籍格式 */
export type BookFormat = 'pdf' | 'epub'

/** 阅读状态标签 */
export type ReadingStatus = 'want' | 'reading' | 'paused' | 'finished' | 'dropped'

export const READING_STATUSES: ReadingStatus[] = [
  'want',
  'reading',
  'paused',
  'finished',
  'dropped'
]

export const STATUS_LABELS: Record<ReadingStatus, string> = {
  want: '想读',
  reading: '在读',
  paused: '搁置',
  finished: '已读',
  dropped: '弃读'
}

export const STATUS_COLORS: Record<ReadingStatus, string> = {
  want: '#8e8e93',
  reading: '#0a84ff',
  paused: '#ff9f0a',
  finished: '#30d158',
  dropped: '#ff453a'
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
  /** 当前页码（PDF） */
  page?: number
  /** 上次阅读时间 ISO 字符串 */
  lastReadAt?: string
  /** 阅读时长累计（秒） */
  secondsSpent?: number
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
  /** 绝对路径，指向用户自己电脑上的文件（不拷贝文件） */
  filePath: string
  format: BookFormat
  meta: BookMeta
  progress: ProgressRecord
  status: ReadingStatus
  /** 用户自定义标签 id 列表 */
  tagIds: string[]
  /** 封面图片的 data URL，或指向应用缓存的图片文件名 */
  cover?: string
  addedAt: string
  updatedAt: string
}

/** 全局数据 */
export interface AppData {
  version: number
  books: Book[]
  tags: Tag[]
}

/** 添加书籍时的输入 */
export interface AddBookPayload {
  filePath: string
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
