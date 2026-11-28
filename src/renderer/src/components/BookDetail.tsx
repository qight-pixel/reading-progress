import { useEffect, useMemo, useState } from 'react'
import type { Book, BookMeta, PercentMode, ReadingStatus, Tag } from '../../../shared/types'
import { READING_STATUSES, STATUS_COLORS, STATUS_LABELS } from '../../../shared/types'
import { computeAutoPercent, currentChapterName } from '../../../shared/progress'
import { NoteComposer, NoteGroups } from './NoteEditor'
import type { ReaderKind } from '../../../shared/api'

interface Props {
  book: Book
  tags: Tag[]
  onClose: () => void
  onUpdate: (book: Book) => void
  onRemove: () => void
  onCreateTag: (name: string, color?: string) => Promise<Tag>
  onOpen: (reader: ReaderKind) => void
  onError: (msg: string) => void
  /** 打开全屏笔记汇总页 */
  onOpenNotes: () => void
}

const READER_OPTIONS: { kind: ReaderKind; label: string }[] = [
  { kind: 'books', label: 'Apple Books' },
  { kind: 'wps', label: 'WPS' },
  { kind: 'preview', label: '预览' }
]

/** 阅读进度编辑器的表单状态 */
interface ProgressForm {
  title: string
  author: string
  percent: number
  percentMode: PercentMode
  chapterIndex: number
  customChapter: string
  page: number
  totalPages: number
}

/** 从书籍取出表单初值 */
function formOf(book: Book): ProgressForm {
  return {
    title: book.meta.title,
    author: book.meta.author,
    percent: book.progress.percent,
    percentMode: book.progress.percentMode,
    chapterIndex: book.progress.chapterIndex,
    customChapter: book.progress.customChapter ?? '',
    page: book.progress.page ?? 1,
    totalPages: book.meta.totalPages ?? 0
  }
}

/** 比较两个表单是否有差异（只看真正会被保存的字段） */
function formChanged(a: ProgressForm, b: ProgressForm): boolean {
  return (
    a.title.trim() !== b.title.trim() ||
    a.author.trim() !== b.author.trim() ||
    a.percentMode !== b.percentMode ||
    a.chapterIndex !== b.chapterIndex ||
    a.customChapter.trim() !== b.customChapter.trim() ||
    a.page !== b.page ||
    a.totalPages !== b.totalPages ||
    // 手动模式下百分比才需要单独比
    (a.percentMode === 'manual' && a.percent !== b.percent)
  )
}

export function BookDetail({
  book,
  tags,
  onClose,
  onUpdate,
  onRemove,
  onCreateTag,
  onOpen,
  onError,
  onOpenNotes
}: Props) {
  const [form, setForm] = useState<ProgressForm>(() => formOf(book))
  const [newTagName, setNewTagName] = useState('')
  const [confirmRemove, setConfirmRemove] = useState(false)

  // 切换书籍时重置表单
  useEffect(() => {
    setForm(formOf(book))
    setConfirmRemove(false)
  }, [book.id])

  const chapters = book.meta.chapters

  // 更新某个字段
  const set = <K extends keyof ProgressForm>(key: K, value: ProgressForm[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }))

  /** 是否被改动过 —— 决定要不要显示「保存 / 取消」 */
  const dirty = formChanged(form, formOf(book))

  /** auto 模式下，页码变化实时推算百分比 */
  const autoPercent = computeAutoPercent(form.page, form.totalPages)
  const displayPercent =
    form.percentMode === 'auto' ? (autoPercent ?? form.percent) : form.percent

  /** 恢复成当前保存的值 */
  const revert = () => setForm(formOf(book))

  const save = async () => {
    try {
      const metaPatch: Partial<BookMeta> = {
        title: form.title.trim() || book.meta.title,
        author: form.author.trim(),
        totalPages: form.totalPages > 0 ? form.totalPages : undefined
      }
      await window.api.books.updateMeta(book.id, metaPatch)
      const updated = await window.api.books.updateProgress(book.id, {
        percent: form.percentMode === 'auto' ? (autoPercent ?? form.percent) : form.percent,
        percentMode: form.percentMode,
        chapterIndex: form.chapterIndex,
        customChapter: form.customChapter.trim() || undefined,
        page: form.page || undefined,
        lastReadAt: new Date().toISOString()
      })
      onUpdate(updated)
    } catch (err) {
      onError(err instanceof Error ? err.message : '保存失败')
    }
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

  const chapterDisplay = currentChapterName(book)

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
            <>
              <input
                className="input"
                value={form.title}
                onChange={(e) => set('title', e.target.value)}
                placeholder="书名"
              />
              <input
                className="input"
                value={form.author}
                onChange={(e) => set('author', e.target.value)}
                placeholder="作者"
              />
              <div className="detail-submeta">
                {book.format.toUpperCase()}
                {book.format === 'pdf'
                  ? form.totalPages
                    ? ` · ${form.totalPages} 页`
                    : ''
                  : chapters.length > 0
                    ? ` · ${chapters.length} 章`
                    : ''}
                {chapterDisplay ? ` · ${chapterDisplay}` : ''}
              </div>
            </>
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

        {/* 进度 */}
        <section className="section">
          <h3 className="section-title">阅读进度</h3>

          <div className="progress-editor">
            {/* 百分比模式 */}
            <div className="field">
              <label className="field-label">进度计算方式</label>
              <div className="mode-switch">
                <button
                  className={`mode-btn ${form.percentMode === 'auto' ? 'active' : ''}`}
                  onClick={() => set('percentMode', 'auto')}
                >
                  自动（页码推算）
                </button>
                <button
                  className={`mode-btn ${form.percentMode === 'manual' ? 'active' : ''}`}
                  onClick={() => set('percentMode', 'manual')}
                >
                  手动
                </button>
              </div>
              {form.percentMode === 'auto' && !form.totalPages && (
                <div className="field-hint warn">这本书没有总页数，无法自动推算，请填写总页数</div>
              )}
            </div>

            {/* 页码 */}
            <div className="field">
              <label className="field-label">
                当前页码 / 总页数
                <span className="field-hint-inline">（自填）</span>
              </label>
              <div className="page-row">
                <input
                  type="number"
                  className="input input-num"
                  value={form.page || ''}
                  min={1}
                  placeholder="当前页"
                  onChange={(e) => set('page', Number(e.target.value))}
                />
                <span className="page-sep">/</span>
                <input
                  type="number"
                  className="input input-num"
                  value={form.totalPages || ''}
                  min={1}
                  placeholder="总页数"
                  onChange={(e) => set('totalPages', Number(e.target.value))}
                />
                {form.percentMode === 'auto' && (
                  <span className="page-hint">
                    {autoPercent !== undefined ? `≈ ${autoPercent}%` : '—'}
                  </span>
                )}
              </div>
              {book.format === 'epub' && (
                <div className="field-hint">
                  EPUB 没有真实页码，总页数需要自己填；不填则无法自动推算
                </div>
              )}
            </div>

            {/* 百分比 */}
            <div className="field">
              <label className="field-label">
                进度百分比
                {form.percentMode === 'auto' && (
                  <span className="field-hint-inline">（由页码自动推算，改页码即可）</span>
                )}
              </label>
              <div className="percent-row">
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={0.5}
                  value={displayPercent}
                  onChange={(e) => set('percent', Number(e.target.value))}
                  className="slider"
                  disabled={form.percentMode === 'auto'}
                />
                <input
                  type="number"
                  className="input input-num"
                  value={displayPercent}
                  min={0}
                  max={100}
                  step={0.5}
                  onChange={(e) => set('percent', Number(e.target.value))}
                  disabled={form.percentMode === 'auto'}
                />
                <span className="percent-unit">%</span>
              </div>
              {form.percentMode === 'manual' && (
                <div className="quick-buttons">
                  {[10, 25, 50, 75, 100].map((p) => (
                    <button
                      key={p}
                      className="btn btn-sm"
                      onClick={() => set('percent', p)}
                    >
                      {p}%
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* 自填章节 */}
            <div className="field">
              <label className="field-label">
                当前章节
                <span className="field-hint-inline">（自填会覆盖目录里的章节名）</span>
              </label>
              <input
                className="input input-block"
                value={form.customChapter}
                placeholder="例如：第三章 造形的要素"
                onChange={(e) => set('customChapter', e.target.value)}
              />
              {chapters.length > 0 && (
                <select
                  className="select select-full"
                  value={form.chapterIndex}
                  onChange={(e) => set('chapterIndex', Number(e.target.value))}
                >
                  <option value={-1}>不指定目录章节</option>
                  {chapters.map((c, i) => (
                    <option key={`${c.title}-${i}`} value={i}>
                      {c.page ? `${c.page}. ` : ''}
                      {c.title}
                    </option>
                  ))}
                </select>
              )}
              {form.customChapter.trim() && (
                <div className="field-hint">自填章节优先显示</div>
              )}
            </div>

            <div className="detail-submeta">{lastRead}</div>

            {/* 只有真的改了才出现保存 / 取消 */}
            {dirty && (
              <div className="detail-buttons dirty-bar">
                <span className="dirty-hint">有未保存的修改</span>
                <button className="btn btn-primary btn-sm" onClick={save}>
                  保存
                </button>
                <button className="btn btn-ghost btn-sm" onClick={revert}>
                  取消
                </button>
              </div>
            )}
          </div>
        </section>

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

        {/* 读书笔记 */}
        <NotesSection
          book={book}
          onUpdate={onUpdate}
          onError={onError}
          onOpenFull={onOpenNotes}
        />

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
                  className={`chapter-item ${
                    !form.customChapter.trim() && form.chapterIndex === i ? 'current' : ''
                  }`}
                  onClick={() => {
                    set('chapterIndex', i)
                    if (c.page) set('page', c.page)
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

/** 读书笔记区块（详情面板内的紧凑版） */
function NotesSection({
  book,
  onUpdate,
  onError,
  onOpenFull
}: {
  book: Book
  onUpdate: (book: Book) => void
  onError: (msg: string) => void
  /** 打开全屏笔记汇总页 */
  onOpenFull: () => void
}) {
  const notes = book.notes ?? []

  return (
    <section className="section">
      <h3 className="section-title">
        读书笔记 <span className="section-count">{notes.length} 条</span>
        <button className="section-title-action" onClick={onOpenFull}>
          汇总查看
        </button>
      </h3>

      <NoteComposer book={book} onUpdate={onUpdate} onError={onError} />

      {notes.length === 0 ? (
        <div className="field-empty">还没有笔记</div>
      ) : (
        <NoteGroups book={book} notes={notes} onUpdate={onUpdate} onError={onError} />
      )}
    </section>
  )
}
