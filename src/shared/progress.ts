import type { Book, PercentMode, ProgressRecord } from './types'

/**
 * 根据页码和总页数计算进度百分比。
 * 数据不足时返回 undefined，交给手动值兜底。
 */
export function computeAutoPercent(page?: number, totalPages?: number): number | undefined {
  if (!page || !totalPages || totalPages <= 0) return undefined
  const pct = (page / totalPages) * 100
  if (!Number.isFinite(pct)) return undefined
  return Math.max(0, Math.min(100, Math.round(pct * 10) / 10))
}

/**
 * 根据当前模式和页码算出最终百分比。
 * auto 模式下用页码推算；推算不出来时退回已存的百分比。
 */
export function resolvePercent(progress: ProgressRecord, totalPages?: number): number {
  if (progress.percentMode === 'auto') {
    const auto = computeAutoPercent(progress.page, totalPages)
    if (auto !== undefined) return auto
  }
  return progress.percent
}

/** 进度百分比是否是自动推算出来的 */
export function isAutoPercent(progress: ProgressRecord): boolean {
  return progress.percentMode === 'auto'
}

/**
 * 把旧的进度数据升级到当前结构：
 * - 补上 percentMode（旧的没有这个字段，一律视为手动）
 */
export function migrateProgress(raw: any): ProgressRecord {
  const mode: PercentMode = raw?.percentMode === 'auto' ? 'auto' : 'manual'
  return {
    percent: typeof raw?.percent === 'number' ? raw.percent : 0,
    percentMode: mode,
    chapterIndex: typeof raw?.chapterIndex === 'number' ? raw.chapterIndex : -1,
    chapterTitle: raw?.chapterTitle,
    customChapter: raw?.customChapter,
    page: typeof raw?.page === 'number' ? raw.page : undefined,
    lastReadAt: raw?.lastReadAt,
    secondsSpent: typeof raw?.secondsSpent === 'number' ? raw.secondsSpent : 0
  }
}

/** 当前进度的展示用章节名：自填章节优先于目录章节 */
export function currentChapterName(book: Book): string | undefined {
  const custom = book.progress.customChapter?.trim()
  if (custom) return custom
  if (book.progress.chapterTitle) return book.progress.chapterTitle
  return undefined
}
