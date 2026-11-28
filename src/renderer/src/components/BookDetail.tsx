import { useEffect, useMemo, useState } from 'react'
import type { Book, BookMeta, ReadingStatus, Tag } from '../../../shared/types'
import { READING_STATUSES, STATUS_COLORS, STATUS_LABELS } from '../../../shared/types'
import type { ReaderKind } from '../../../shared/api'

interface Props {
  book: Book
  tags: Tag[]
  onClose: () => void
  onUpdate: (book: Book) => void
  onRemove: () => void
  onCreateTag: (name: string, color?: string) => Promise<Tag>
  onOpen: (reader: ReaderKind) => void
}

const READER_OPTIONS: { kind: ReaderKind; label: string }[] = [
  { kind: 'books', label: 'Apple Books' },
  { kind: 'wps', label: 'WPS' },
  { kind: 'preview', label: '预览' }
]

export function BookDetail({
  book,
  tags,
  onClose,
  onUpdate,
  onRemove,
  onCreateTag,
  onOpen
}: Props) {
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(book.meta.title)
  const [author, setAuthor] = useState(book.meta.author)
  const [percent, setPercent] = useState(book.progress.percent)
  const [chapterIndex, setChapterIndex] = useState(book.progress.chapterIndex)
  const [page, setPage] = useState(book.progress.page ?? 1)
  const [newTagName, setNewTagName] = useState('')
  const [confirmRemove, setConfirmRemove] = useState(false)

  // 切换书籍时重置表单
  useEffect(() => {
    setTitle(book.meta.title)
    setAuthor(book.meta.author)
    setPercent(book.progress.percent)
    setChapterIndex(book.progress.chapterIndex)
    setPage(book.progress.page ?? 1)
    setEditing(false)
    setConfirmRemove(false)
  }, [book.id])

  const chapters = book.meta.chapters
  const currentChapter = chapterIndex >= 0 ? chapters[chapterIndex] : undefined

  const save = async () => {
    const metaPatch: Partial<BookMeta> = { title: title.trim() || book.meta.title, author: author.trim() }
    const updatedMeta = await window.api.books.updateMeta(book.id, metaPatch)
    const updatedProgress = await window.api.books.updateProgress(book.id, {
      percent,
      chapterIndex,
      page: book.format === 'pdf' ? page : undefined,
      lastReadAt: new Date().toISOString()
    })
    onUpdate(updatedProgress)
    void updatedMeta
    setEditing(false)
  }

  const setStatus = async (status: ReadingStatus) => {
    const updated = await window.api.books.updateStatus(book.id, status)
    onUpdate(updated)
  }

  const toggleTag = async (tagId: string) => {
    const next = book.tagIds.includes(tagId)
      ? book.tagIds.filter((t) => t !== tagId)
      : [...book.tagIds, tagId]
    const updated = await window.api.books.setTags(book.id, next)
    onUpdate(updated)
  }

  const addTag = async () => {
    const name = newTagName.trim()
    if (!name) return
    const tag = await onCreateTag(name)
    const updated = await window.api.books.setTags(book.id, [...book.tagIds, tag.id])
    onUpdate(updated)
    setNewTagName('')
  }

  const lastRead = useMemo(() => {
    if (!book.progress.lastReadAt) return '还没读过'
    const d = new Date(book.progress.lastReadAt)
    return `上次阅读：${d.toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    })}`
  }, [book.progress.lastReadAt])

  return (
    <div className="detail-panel">
      <div className="detail-header">
        <button className="btn btn-ghost btn-icon" onClick={onClose} title="关闭">
          ←
        </button>
        <span className="detail-header-title">书籍详情</span>
      </div>

      <div className="detail-scroll">
        <div className="detail-hero">
          {book.cover ? (
            <img className="detail-cover" src={book.cover} alt={book.meta.title} />
          ) : (
            <div className="detail-cover placeholder">
              <span>{book.meta.title.slice(0, 2)}</span>
            </div>
          )}
          <div className="detail-hero-info">
            {editing ? (
              <>
                <input
                  className="input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="书名"
                />
                <input
                  className="input"
                  value={author}
                  onChange={(e) => setAuthor(e.target.value)}
                  placeholder="作者"
                />
              </>
            ) : (
              <>
                <h2 className="detail-title">{book.meta.title}</h2>
                <div className="detail-author">{book.meta.author || '未知作者'}</div>
                <div className="detail-submeta">
                  {book.format.toUpperCase()}
                  {book.meta.totalPages ? ` · ${book.meta.totalPages} 页` : ''}
                </div>
              </>
            )}
          </div>
        </div>

        <div className="detail-actions">
          <div className="reader-buttons">
            {READER_OPTIONS.map((opt) => (
              <button key={opt.kind} className="btn btn-sm" onClick={() => onOpen(opt.kind)}>
                {opt.label}
              </button>
            ))}
          </div>
          <button
            className="btn btn-sm btn-ghost"
            onClick={() => window.api.books.reveal(book.id)}
            title="在访达中显示"
          >
            定位文件
          </button>
        </div>

        {/* 状态 */}
        <section className="section">
          <h3 className="section-title">阅读状态</h3>
          <div className="status-row">
            {READING_STATUSES.map((s) => (
              <button
                key={s}
                className={`status-chip ${book.status === s ? 'active' : ''}`}
                style={
                  book.status === s
                    ? { background: STATUS_COLORS[s], borderColor: STATUS_COLORS[s] }
                    : undefined
                }
                onClick={() => setStatus(s)}
              >
                {STATUS_LABELS[s]}
              </button>
            ))}
          </div>
        </section>

        {/* 进度 */}
        <section className="section">
          <h3 className="section-title">阅读进度</h3>

          <div className="progress-editor">
            <div className="percent-row">
              <input
                type="range"
                min={0}
                max={100}
                step={0.5}
                value={percent}
                onChange={(e) => setPercent(Number(e.target.value))}
                className="slider"
                disabled={!editing}
              />
              <input
                type="number"
                className="input input-num"
                value={percent}
                min={0}
                max={100}
                step={0.5}
                onChange={(e) => setPercent(Number(e.target.value))}
                disabled={!editing}
              />
              <span className="percent-unit">%</span>
            </div>

            <div className="field">
              <label className="field-label">当前章节</label>
              {chapters.length > 0 ? (
                <select
                  className="select select-full"
                  value={chapterIndex}
                  onChange={(e) => setChapterIndex(Number(e.target.value))}
                  disabled={!editing}
                >
                  <option value={-1}>未指定</option>
                  {chapters.map((c, i) => (
                    <option key={`${c.title}-${i}`} value={i}>
                      {c.page ? `${c.page}. ` : ''}
                      {c.title}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="field-empty">这本书没有可解析的目录</div>
              )}
            </div>

            {book.format === 'pdf' && (
              <div className="field">
                <label className="field-label">
                  当前页码
                  {book.meta.totalPages ? `（共 ${book.meta.totalPages} 页）` : ''}
                </label>
                <input
                  type="number"
                  className="input input-num input-block"
                  value={page}
                  min={1}
                  max={book.meta.totalPages}
                  onChange={(e) => setPage(Number(e.target.value))}
                  disabled={!editing}
                />
              </div>
            )}

            <div className="field">
              <label className="field-label">手动标记进度</label>
              <div className="quick-buttons">
                {[10, 25, 50, 75, 100].map((p) => (
                  <button
                    key={p}
                    className="btn btn-sm"
                    onClick={() => setPercent(p)}
                    disabled={!editing}
                  >
                    {p}%
                  </button>
                ))}
              </div>
            </div>

            <div className="detail-submeta">{lastRead}</div>

            <div className="detail-buttons">
              {editing ? (
                <>
                  <button className="btn btn-primary" onClick={save}>
                    保存
                  </button>
                  <button
                    className="btn btn-ghost"
                    onClick={() => {
                      setEditing(false)
                      setTitle(book.meta.title)
                      setAuthor(book.meta.author)
                      setPercent(book.progress.percent)
                      setChapterIndex(book.progress.chapterIndex)
                      setPage(book.progress.page ?? 1)
                    }}
                  >
                    取消
                  </button>
                </>
              ) : (
                <button className="btn btn-primary" onClick={() => setEditing(true)}>
                  编辑进度
                </button>
              )}
            </div>
          </div>
        </section>

        {/* 章节列表 */}
        {chapters.length > 0 && (
          <section className="section">
            <h3 className="section-title">
              目录 <span className="section-count">{chapters.length} 章</span>
            </h3>
            <div className="chapter-list">
              {chapters.map((c, i) => (
                <button
                  key={`${c.title}-${i}`}
                  className={`chapter-item ${currentChapter?.title === c.title ? 'current' : ''}`}
                  onClick={() => {
                    setChapterIndex(i)
                    if (c.page) setPage(c.page)
                    setEditing(true)
                  }}
                >
                  {c.page ? <span className="chapter-page">{c.page}</span> : null}
                  <span className="chapter-name">{c.title}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* 标签 */}
        <section className="section">
          <h3 className="section-title">标签</h3>
          <div className="tag-picker">
            {tags.map((t) => (
              <button
                key={t.id}
                className={`tag-chip ${book.tagIds.includes(t.id) ? 'active' : ''}`}
                style={
                  book.tagIds.includes(t.id)
                    ? { background: t.color, borderColor: t.color }
                    : { color: t.color, borderColor: `${t.color}66` }
                }
                onClick={() => toggleTag(t.id)}
              >
                {t.name}
              </button>
            ))}
          </div>
          <div className="tag-add-row">
            <input
              className="input"
              placeholder="新建标签…"
              value={newTagName}
              onChange={(e) => setNewTagName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void addTag()
              }}
            />
            <button className="btn btn-sm" onClick={addTag} disabled={!newTagName.trim()}>
              添加
            </button>
          </div>
        </section>

        {/* 文件信息 */}
        <section className="section">
          <h3 className="section-title">文件</h3>
          <div className="file-path" title={book.filePath}>
            {book.filePath}
          </div>
          <div className="detail-submeta">
            添加于 {new Date(book.addedAt).toLocaleDateString('zh-CN')}
          </div>
        </section>

        <section className="section">
          {confirmRemove ? (
            <div className="confirm-row">
              <span>确定要移除这本书吗？（不会删除原文件）</span>
              <button className="btn btn-danger btn-sm" onClick={onRemove}>
                确认移除
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => setConfirmRemove(false)}>
                取消
              </button>
            </div>
          ) : (
            <button className="btn btn-ghost btn-sm" onClick={() => setConfirmRemove(true)}>
              从书架移除
            </button>
          )}
        </section>
      </div>
    </div>
  )
}
