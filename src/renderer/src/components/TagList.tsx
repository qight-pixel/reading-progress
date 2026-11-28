import { useRef, useState } from 'react'
import type { Tag } from '../../../shared/types'
import { moveItem } from '../../../shared/tags'

interface Props {
  tags: Tag[]
  /** 每个标签被多少本书使用 */
  usage: Record<string, number>
  /** 当前正在筛选的标签 id */
  activeTagIds: string[]
  onToggle: (id: string) => void
  onRemove: (id: string) => void
  onReorder: (orderedIds: string[]) => void
  onManage: () => void
}

/**
 * 侧边栏的标签列表，支持拖拽排序。
 * 用原生 HTML5 drag & drop，不引入额外依赖。
 */
export function TagList({
  tags,
  usage,
  activeTagIds,
  onToggle,
  onRemove,
  onReorder,
  onManage
}: Props) {
  // 正在被拖动的标签 id
  const dragId = useRef<string | null>(null)
  // 拖动源的下标。用 ref 而不是 state：
  // dragstart -> dragover -> drop 通常在同一个事件循环里连发，
  // state 还没提交，drop 里读到的是旧值。
  const dragIndex = useRef<number | null>(null)
  // 拖动经过的目标位置（用于显示插入指示线）
  const [overIndex, setOverIndex] = useState<number | null>(null)
  // 拖动源的下标（仅用于样式）
  const [dragIndexState, setDragIndexState] = useState<number | null>(null)

  const handleDragStart = (index: number, id: string) => {
    dragId.current = id
    dragIndex.current = index
    setDragIndexState(index)
  }

  const handleDragOver = (index: number) => {
    if (dragId.current === null) return
    if (overIndex !== index) setOverIndex(index)
  }

  const handleDrop = (index: number) => {
    const from = dragIndex.current
    const id = dragId.current
    dragId.current = null
    dragIndex.current = null
    setDragIndexState(null)
    setOverIndex(null)
    if (from === null || !id) return
    const ids = tags.map((t) => t.id)
    const fromIdx = ids.indexOf(id)
    if (fromIdx < 0) return
    // 拖到后面时，目标下标要减一（移除源元素后位置会前移）
    const target = index > fromIdx ? index - 1 : index
    const next = moveItem(ids, fromIdx, target)
    if (next.join() !== ids.join()) onReorder(next)
  }

  const handleDragEnd = () => {
    dragId.current = null
    dragIndex.current = null
    setDragIndexState(null)
    setOverIndex(null)
  }

  return (
    <div className="filter-group">
      <div className="filter-title">
        标签
        <button className="filter-title-add" onClick={onManage} title="管理标签">
          管理
        </button>
      </div>

      {tags.length === 0 ? (
        <div className="field-empty" style={{ padding: '4px 8px' }}>
          还没有标签
        </div>
      ) : (
        <div className="tag-drag-list">
          {tags.map((t, i) => (
            <div
              key={t.id}
              className={`filter-row draggable ${overIndex === i ? 'drag-over' : ''} ${
                dragIndexState === i ? 'dragging' : ''
              }`}
              draggable
              onDragStart={() => handleDragStart(i, t.id)}
              onDragOver={(e) => {
                e.preventDefault()
                handleDragOver(i)
              }}
              onDrop={(e) => {
                e.preventDefault()
                handleDrop(i)
              }}
              onDragEnd={handleDragEnd}
            >
              <span className="drag-handle" title="拖拽排序">
                ⠿
              </span>
              <button
                className={`filter-item ${activeTagIds.includes(t.id) ? 'active' : ''}`}
                onClick={() => onToggle(t.id)}
              >
                <span className="dot" style={{ background: t.color }} />
                <span>{t.name}</span>
                <span className="count">{usage[t.id] ?? 0}</span>
              </button>
              <button
                className="filter-delete"
                onClick={() => onRemove(t.id)}
                title={`删除标签「${t.name}」`}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
