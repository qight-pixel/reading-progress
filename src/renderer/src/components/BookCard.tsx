import { useState } from 'react'
import type { Book, Tag } from '../../../shared/types'
import { STATUS_COLORS, STATUS_LABELS } from '../../../shared/types'
import { currentChapterName, resolvePercent } from '../../../shared/progress'
import type { ReaderKind } from '../../../shared/api'

interface Props {
  book: Book
  tags: Tag[]
  selected: boolean
  onSelect: () => void
  onOpen: (reader: ReaderKind) => void
  /** 从书架移除这本书 */
  onRemove: () => void
}

const READER_OPTIONS: { kind: ReaderKind; label: string }[] = [
  { kind: 'books', label: 'Apple Books' },
  { kind: 'wps', label: 'WPS' },
  { kind: 'preview', label: '预览' }
]

export function BookCard({ book, tags, selected, onSelect, onOpen, onRemove }: Props) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const bookTags = tags.filter((t) => book.tagIds.includes(t.id))
  const percent = resolvePercent(book.progress, book.meta.totalPages)
  const chapter = currentChapterName(book)

  return (
    <div
      className={`book-card ${selected ? 'selected' : ''}`}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onSelect()
      }}
    >
      {/* 卡片上的删除入口 */}
      <button
        className={`card-delete ${confirmRemove ? 'confirming' : ''}`}
        title={confirmRemove ? '再次点击确认删除' : '从书架移除'}
        onClick={(e) => {
          e.stopPropagation()
          if (confirmRemove) {
            onRemove()
          } else {
            setConfirmRemove(true)
            // 5 秒内没点确认就自动取消
            window.setTimeout(() => setConfirmRemove(false), 5000)
          }
        }}
      >
        {confirmRemove ? '确认删除?' : '✕'}
      </button>

      <div className="cover-wrap">
        {book.cover ? (
          <img className="cover" src={book.cover} alt={book.meta.title} />
        ) : (
          <div className="cover placeholder">
            <span>{book.meta.title.slice(0, 2)}</span>
          </div>
        )}
        <div className="cover-format">{book.format.toUpperCase()}</div>
        <div className="progress-ring-overlay">
          <span className="progress-num">{Math.round(percent)}%</span>
        </div>
      </div>

      <div className="book-info">
        <div className="book-title" title={book.meta.title}>
          {book.meta.title}
        </div>
        <div className="book-author">{book.meta.author || '未知作者'}</div>

        <div className="progress-bar" title={`${percent}%`}>
          <div
            className="progress-fill"
            style={{
              width: `${percent}%`,
              background: STATUS_COLORS[book.status]
            }}
          />
        </div>

        <div className="book-meta-row">
          <span
            className="status-pill"
            style={{ background: `${STATUS_COLORS[book.status]}22`, color: STATUS_COLORS[book.status] }}
          >
            {STATUS_LABELS[book.status]}
          </span>
          {chapter && (
            <span className="chapter-label" title={chapter}>
              {chapter}
            </span>
          )}
          {book.notes && book.notes.length > 0 && (
            <span className="note-badge" title={`${book.notes.length} 条笔记`}>
              ✎ {book.notes.length}
            </span>
          )}
        </div>

        {bookTags.length > 0 && (
          <div className="tag-row">
            {bookTags.map((t) => (
              <span key={t.id} className="mini-tag" style={{ background: `${t.color}22`, color: t.color }}>
                {t.name}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="card-actions" onClick={(e) => e.stopPropagation()}>
        <button className="btn btn-sm" onClick={() => setMenuOpen((v) => !v)}>
          打开
        </button>
        {menuOpen && (
          <div className="menu" onMouseLeave={() => setMenuOpen(false)}>
            {READER_OPTIONS.map((opt) => (
              <button
                key={opt.kind}
                className="menu-item"
                onClick={() => {
                  setMenuOpen(false)
                  onOpen(opt.kind)
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
