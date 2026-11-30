import { useMemo, useRef, useState } from 'react'
import type { Book } from '../../../shared/types'
import { KIND_LABELS, STATUS_COLORS, STATUS_LABELS } from '../../../shared/types'
import { resolvePercent } from '../../../shared/progress'
import { moveItem } from '../../../shared/tags'
import { NoteComposer, NoteGroups } from './NoteEditor'
import { matchedNotes, parseQuery, searchAllBooks } from './note-search'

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

  // 搜索关键词
  const [query, setQuery] = useState('')
  // 选中的位置标签（null = 不筛选）
  const [activeChip, setActiveChip] = useState<string | null>(null)

  const words = useMemo(() => parseQuery(query), [query])
  const searching = words.length > 0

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

  /** 左侧分两组：书籍（电子书 + 纸质书）和网址 */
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

  /**
   * 搜索 + 标签筛选后的笔记。
   * 两个条件取交集：既要命中关键词，也要落在选中的位置标签里。
   */
  const filteredNotes = useMemo(() => {
    let list = searching ? matchedNotes(book, words) : notes
    if (activeChip) {
      list = list.filter((n) => (n.chapterTitle ?? '未指定位置') === activeChip)
    }
    return list
  }, [book, notes, words, searching, activeChip])

  /**
   * 其他书里的搜索结果。
   * 当前书的结果已经在主面板显示了，这里只列别的书。
   */
  const otherHits = useMemo(() => {
    if (!searching) return []
    return searchAllBooks(books, words, book.id).filter((h) => h.book.id !== book.id)
  }, [books, words, searching, book.id])

  /** 有搜索词但当前书一条都没命中 */
  const currentEmpty = searching && filteredNotes.length === 0

  /** 点位置标签：选中 / 再点取消 */
  const toggleChip = (title: string) => {
    setActiveChip((prev) => (prev === title ? null : title))
  }

  /** 搜索结果的总条数 */
  const totalHits = useMemo(() => {
    if (!searching) return 0
    return (
      filteredNotes.length +
      otherHits.reduce((sum, h) => sum + h.notes.length, 0)
    )
  }, [searching, filteredNotes, otherHits])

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
                {` · 进度 ${Math.round(percent)}%`}
              </div>
            </div>
            <div className="notes-header-count">
              <span className="notes-count-num">{notes.length}</span>
              <span className="notes-count-label">条笔记</span>
            </div>
          </header>

          {/* 搜索框：在位置标签汇总的上方 */}
          <div className="notes-search-row">
            <div className="notes-search-box">
              <span className="notes-search-icon">🔍</span>
              <input
                className="notes-search-input"
                type="search"
                placeholder="搜索笔记内容或位置…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoFocus={false}
              />
              {query && (
                <button
                  className="notes-search-clear"
                  onClick={() => setQuery('')}
                  title="清空搜索"
                >
                  ✕
                </button>
              )}
            </div>
            {searching && (
              <div className="notes-search-status">
                找到 {totalHits} 条
              </div>
            )}
          </div>

          {/* 位置标签汇总：可点击筛选 */}
          {groupStats.length > 0 && (
            <div className="notes-chapter-stats">
              {groupStats.map(([title, count]) => (
                <button
                  key={title}
                  className={`notes-stat-chip ${activeChip === title ? 'active' : ''}`}
                  onClick={() => toggleChip(title)}
                  title={activeChip === title ? '点击取消筛选' : `只看「${title}」的笔记`}
                >
                  {title}
                  <span className="notes-stat-count">{count}</span>
                </button>
              ))}
              {activeChip && (
                <button
                  className="notes-stat-clear"
                  onClick={() => setActiveChip(null)}
                  title="取消位置筛选"
                >
                  显示全部
                </button>
              )}
            </div>
          )}

          <div className="notes-scroll">
            {notes.length === 0 ? (
              <div className="empty">
                <div className="empty-icon">✎</div>
                <p className="empty-title">这个条目还没有笔记</p>
                <p className="empty-sub">在下面写下你的第一条笔记</p>
              </div>
            ) : currentEmpty ? (
              <div className="empty">
                <div className="empty-icon">🔍</div>
                <p className="empty-title">这本书里没有匹配的笔记</p>
                <p className="empty-sub">
                  {activeChip
                    ? `试试换个关键词，或者点「显示全部」取消位置筛选`
                    : '换个关键词试试'}
                </p>
              </div>
            ) : (
              <NoteGroups
                book={book}
                notes={filteredNotes}
                onUpdate={onUpdate}
                onError={onError}
                highlight={words}
              />
            )}

            {/* 其他书里的搜索结果 */}
            {otherHits.length > 0 && (
              <div className="notes-other-hits">
                <div className="notes-other-hits-title">其他条目里的匹配</div>
                {otherHits.map((h) => (
                  <div key={h.book.id} className="notes-other-hit-group">
                    <button
                      className="notes-other-hit-book"
                      onClick={() => onSwitchBook(h.book.id)}
                      title="切换到这个条目"
                    >
                      {h.book.meta.title}
                      <span className="notes-other-hit-count">{h.notes.length}</span>
                    </button>
                    <NoteGroups
                      book={h.book}
                      notes={h.notes}
                      onUpdate={onUpdate}
                      onError={onError}
                      highlight={words}
                    />
                  </div>
                ))}
              </div>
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
