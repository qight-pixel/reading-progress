import type { AppData, Tag } from './types'

/**
 * 按 tagOrder 给标签排序。
 * tagOrder 里没收录的标签按原顺序补到末尾，避免新标签丢失。
 */
export function sortTags(tags: Tag[], tagOrder: string[] = []): Tag[] {
  if (tagOrder.length === 0) return tags
  const byId = new Map(tags.map((t) => [t.id, t]))
  const ordered: Tag[] = []
  for (const id of tagOrder) {
    const t = byId.get(id)
    if (t) {
      ordered.push(t)
      byId.delete(id)
    }
  }
  // 剩下的（新增但还没写进 order 的）追加到末尾
  for (const t of tags) {
    if (byId.has(t.id)) ordered.push(t)
  }
  return ordered
}

/** 从 AppData 里取出排好序的标签 */
export function orderedTags(data: AppData): Tag[] {
  return sortTags(data.tags, data.tagOrder)
}

/**
 * 把一个元素从 from 移到 to 位置，返回新的顺序数组。
 */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= list.length) return list
  const next = [...list]
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}
