import type { Book, ProgressRecord } from './types'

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
 * 根据百分比反推当前页码。
 * 拖动进度条时用：百分比 -> 页码。
 */
export function computePageFromPercent(percent: number, totalPages: number): number {
  if (!totalPages || totalPages <= 0) return 1
  return Math.max(1, Math.min(totalPages, Math.round((percent / 100) * totalPages)))
}

/**
 * 根据「已看 / 总量」算百分比（网课用）。
 */
export function computeRatioPercent(current?: number, total?: number): number | undefined {
  if (current === undefined || total === undefined) return undefined
  if (!total || total <= 0) return undefined
  const pct = (current / total) * 100
  if (!Number.isFinite(pct)) return undefined
  return Math.max(0, Math.min(100, Math.round(pct * 10) / 10))
}

/**
 * 根据百分比反推「已看」的数值（网课用）。
 */
export function computeCurrentFromPercent(percent: number, total: number): number {
  if (!total || total <= 0) return 0
  return Math.max(0, Math.min(total, Math.round((percent / 100) * total)))
}

/**
 * 进度百分比。
 *
 * 网课按「已看 / 总量」算，
 * 其余按存下来的 percent（百分比和页码是双向联动的，保存时已算好）。
 */
export function resolvePercent(progress: ProgressRecord, _totalPages?: number): number {
  const ratio = computeRatioPercent(progress.current, progress.total)
  if (ratio !== undefined) return ratio
  return progress.percent
}

/**
 * 把旧的进度数据升级到当前结构。
 *
 * 老数据里的 percentMode 字段不再使用（进度改为百分比和页码双向联动），
 * 但老版本里 percentMode === 'auto' 的书，percent 是由页码推算出来的，
 * 迁移时按页码重新算一次，免得显示成过期的值。
 */
export function migrateProgress(raw: any, totalPages?: number): ProgressRecord {
  const percent = typeof raw?.percent === 'number' ? raw.percent : 0
  const page = typeof raw?.page === 'number' ? raw.page : undefined

  // 老版本把总页数存在 meta 上，迁移时从外面传进来
  const auto = raw?.percentMode === 'auto' ? computeAutoPercent(page, totalPages) : undefined

  return {
    percent: auto ?? percent,
    chapterIndex: typeof raw?.chapterIndex === 'number' ? raw.chapterIndex : -1,
    chapterTitle: raw?.chapterTitle,
    customChapter: raw?.customChapter,
    page,
    current: typeof raw?.current === 'number' ? raw.current : undefined,
    total: typeof raw?.total === 'number' ? raw.total : undefined,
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
