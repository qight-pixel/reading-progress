import { useState } from 'react'
import type { Book, Tag } from '../../../shared/types'
import { STATUS_COLORS, STATUS_LABELS } from '../../../shared/types'
import type { ReaderKind } from '../../../shared/api'

interface Props {
  book: Book
  tags: Tag[]
  selected: boolean
  onSelect: () => void
  onOpen: (reader: ReaderKind) => void
}

const READER_OPTIONS: { kind: ReaderKind; label: string }[] = [
  { kind: 'books', label: 'Apple Books' },
  { kind: 'wps', label: 'WPS' },
  { kind: 'preview', label: '预览' }
]

export function BookCard({ book, tags, selected, onSelect, onOpen }: Props) {
  const [menuOpen, setMenuOpen] = useState(false)
  const bookTags = tags.filter((t) => book.tagIds.includes(t.id))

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
          <span className="progress-num">{Math.round(book.progress.percent)}%</span>
        </div>
      </div>

      <div className="book-info">
        <div className="book-title" title={book.meta.title}>
          {book.meta.title}
        </div>
        <div className="book-author">{book.meta.author || '未知作者'}</div>

        <div className="progress-bar" title={`${book.progress.percent}%`}>
          <div
            className="progress-fill"
            style={{
              width: `${book.progress.percent}%`,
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
          {book.progress.chapterTitle && (
            <span className="chapter-label" title={book.progress.chapterTitle}>
              {book.progress.chapterTitle}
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
