import { useMemo, useRef, useState } from 'react'
import type { Book } from '../../../shared/types'
import { KIND_LABELS, STATUS_COLORS, STATUS_LABELS } from '../../../shared/types'
import { resolvePercent } from '../../../shared/progress'
import { moveItem } from '../../../shared/tags'
import { NoteComposer, NoteGroups } from './NoteEditor'

interface Props {
  book: Book
  onUpdate: (book: Book) => void
  onError: (msg: string) => void
  onClose: () => void
  /** 跳到某本书的笔记（用于左侧书籍列表） */
  onSwitchBook: (bookId: string) => void
  /** 所有有笔记的书，用于左侧快速切换 */
  books: Book[]
  /** 左侧书籍列表的显示顺序（书籍 id 列表） */
  bookOrder: string[]
  /** 拖拽后保存新顺序 */
  onReorderBooks: (orderedIds: string[]) => void
}

/**
 * 单个条目的笔记汇总页（全屏浮层）。
 * 按位置分组展示所有笔记，可以直接编辑、删除、继续添加。
 */
export function NotesSummary({
  book,
  onUpdate,
  onError,
  onClose,
  onSwitchBook,
  books,
  bookOrder,
  onReorderBooks
}: Props) {
  const notes = book.notes ?? []
  const percent = resolvePercent(book.progress, book.meta.totalPages)

  /** 有笔记的条目 */
  const booksWithNotes = useMemo(
    () => books.filter((b) => (b.notes?.length ?? 0) > 0),
    [books]
  )

  /**
   * 按拖拽顺序排列。
   * 只保留有笔记的书，其余的按顺序放到末尾。
   */
  const sortedBooks = useMemo(() => {
    const list: Book[] = []
    for (const id of bookOrder) {
      const b = booksWithNotes.find((x) => x.id === id)
      if (b) list.push(b)
    }
    // 没被拖拽过的书补到末尾
    for (const b of booksWithNotes) {
      if (!list.includes(b)) list.push(b)
    }
    return list
  }, [booksWithNotes, bookOrder])

  /** 左侧分两组：书籍（电子书 + 纸质书）和网课 */
  const bookGroup = useMemo(
    () => sortedBooks.filter((b) => b.kind !== 'web'),
    [sortedBooks]
  )
  const webGroup = useMemo(
    () => sortedBooks.filter((b) => b.kind === 'web'),
    [sortedBooks]
  )

  /**
   * 某一组里拖拽排序后，把新顺序写回全局顺序。
   * 组外条目的相对位置不变。
   */
  const reorderGroup = (group: 'book' | 'web', orderedGroupIds: string[]) => {
    const groupIds = new Set(
      (group === 'web' ? webGroup : bookGroup).map((b) => b.id)
    )
    let cursor = 0
    const next = sortedBooks.map((b) => {
      if (!groupIds.has(b.id)) return b.id
      return orderedGroupIds[cursor++] ?? b.id
    })
    onReorderBooks(next)
  }

  /** 按位置分组的统计 */
  const groupStats = useMemo(() => {
    const map = new Map<string, number>()
    for (const n of notes) {
      const key = n.chapterTitle ?? '未指定位置'
      map.set(key, (map.get(key) ?? 0) + 1)
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1])
  }, [notes])

  return (
    <div className="notes-overlay" onClick={onClose}>
      <div className="notes-page" onClick={(e) => e.stopPropagation()}>
        {/* 左侧：条目切换（可拖拽排序） */}
        <aside className="notes-sidebar">
          <div className="notes-sidebar-title">有笔记的条目</div>
          <div className="notes-sidebar-hint">拖拽可以调整顺序</div>

          <NotesBookGroup
            title="书籍"
            books={bookGroup}
            currentId={book.id}
            onSwitchBook={onSwitchBook}
            onReorder={(ids) => reorderGroup('book', ids)}
          />

          <NotesBookGroup
            title="网址"
            books={webGroup}
            currentId={book.id}
            onSwitchBook={onSwitchBook}
            onReorder={(ids) => reorderGroup('web', ids)}
          />
        </aside>

        {/* 右侧：笔记汇总 */}
        <main className="notes-main">
          <header className="notes-header">
            <button className="btn btn-ghost btn-icon" onClick={onClose} title="关闭">
              ✕
            </button>
            <div className="notes-header-info">
              <h2 className="notes-header-title">{book.meta.title}</h2>
              <div className="notes-header-sub">
                {KIND_LABELS[book.kind]}
                {book.meta.author ? ` · ${book.meta.author}` : ''}
                {book.meta.totalPages ? ` · ${book.meta.totalPages} 页` : ''}
                {` · 阅读进度 ${Math.round(percent)}%`}
              </div>
            </div>
            <div className="notes-header-count">
              <span className="notes-count-num">{notes.length}</span>
              <span className="notes-count-label">条笔记</span>
            </div>
          </header>

          {groupStats.length > 0 && (
            <div className="notes-chapter-stats">
              {groupStats.map(([title, count]) => (
                <span key={title} className="notes-stat-chip">
                  {title}
                  <span className="notes-stat-count">{count}</span>
                </span>
              ))}
            </div>
          )}

          <div className="notes-scroll">
            {notes.length === 0 ? (
              <div className="empty">
                <div className="empty-icon">✎</div>
                <p className="empty-title">这个条目还没有笔记</p>
                <p className="empty-sub">在下面写下你的第一条笔记</p>
              </div>
            ) : (
              <NoteGroups book={book} notes={notes} onUpdate={onUpdate} onError={onError} />
            )}
          </div>

          {/* 输入框固定在底部，往上翻笔记时也一直能看见 */}
          <div className="notes-composer-dock">
            <NoteComposer book={book} onUpdate={onUpdate} onError={onError} />
          </div>
        </main>
      </div>
    </div>
  )
}

/**
 * 左侧的一个分组（书籍 / 网课），支持拖拽排序。
 * 用原生 HTML5 drag & drop，和侧边栏标签的排序实现一致。
 */
function NotesBookGroup({
  title,
  books,
  currentId,
  onSwitchBook,
  onReorder
}: {
  title: string
  books: Book[]
  currentId: string
  onSwitchBook: (id: string) => void
  onReorder: (orderedIds: string[]) => void
}) {
  // 正在被拖动的书 id
  const dragId = useRef<string | null>(null)
  // 拖动经过的目标位置（用于显示插入指示线）
  const [overIndex, setOverIndex] = useState<number | null>(null)
  // 拖动源的下标（仅用于样式）
  const [dragIndex, setDragIndex] = useState<number | null>(null)

  const handleDrop = (index: number) => {
    const id = dragId.current
    dragId.current = null
    setDragIndex(null)
    setOverIndex(null)
    if (!id) return
    const ids = books.map((b) => b.id)
    const fromIdx = ids.indexOf(id)
    if (fromIdx < 0) return
    // 拖到哪个位置就插到哪个位置（占住目标的位置）
    const next = moveItem(ids, fromIdx, index)
    if (next.join() !== ids.join()) onReorder(next)
  }

  if (books.length === 0) return null

  return (
    <>
      <div className="notes-group-title">{title}</div>
      <div className="notes-book-list">
        {books.map((b, i) => (
          <div
            key={b.id}
            className={`notes-book-row ${overIndex === i ? 'drag-over' : ''} ${
              dragIndex === i ? 'dragging' : ''
            }`}
            draggable
            onDragStart={(e) => {
              dragId.current = b.id
              setDragIndex(i)
              e.dataTransfer.effectAllowed = 'move'
              // Firefox 需要设置数据才会触发拖拽
              e.dataTransfer.setData('text/plain', b.id)
            }}
            onDragOver={(e) => {
              e.preventDefault()
              e.dataTransfer.dropEffect = 'move'
              if (overIndex !== i) setOverIndex(i)
            }}
            onDrop={(e) => {
              e.preventDefault()
              handleDrop(i)
            }}
            onDragEnd={() => {
              dragId.current = null
              setDragIndex(null)
              setOverIndex(null)
            }}
          >
            <span className="drag-handle" title="拖拽排序">
              ⠿
            </span>
            <button
              className={`notes-book-item ${b.id === currentId ? 'active' : ''}`}
              onClick={() => onSwitchBook(b.id)}
            >
              {b.cover ? (
                <img className="notes-book-cover" src={b.cover} alt="" />
              ) : (
                <div className="notes-book-cover placeholder">
                  {b.meta.title.slice(0, 1)}
                </div>
              )}
              <div className="notes-book-info">
                <div className="notes-book-title" title={b.meta.title}>
                  {b.meta.title}
                </div>
                <div className="notes-book-meta">
                  <span
                    className="notes-book-status"
                    style={{
                      background: `${STATUS_COLORS[b.status]}22`,
                      color: STATUS_COLORS[b.status]
                    }}
                  >
                    {STATUS_LABELS[b.status]}
                  </span>
                  {` ${Math.round(resolvePercent(b.progress, b.meta.totalPages))}%`}
                </div>
              </div>
            </button>
          </div>
        ))}
      </div>
    </>
  )
}
