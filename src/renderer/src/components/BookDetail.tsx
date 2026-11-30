import { useEffect, useMemo, useRef, useState } from 'react'
import type { Book, BookMeta, ReadingStatus, Tag } from '../../../shared/types'
import {
  KIND_LABELS,
  READING_STATUSES,
  STATUS_COLORS,
  STATUS_LABELS
} from '../../../shared/types'
import {
  computeAutoPercent,
  computeCurrentFromPercent,
  computePageFromPercent,
  computeRatioPercent,
  currentChapterName
} from '../../../shared/progress'
import { NoteComposer, NoteGroups } from './NoteEditor'
import { useUnsaved } from './unsaved'
import { copyText } from '../clipboard'
import type { ReaderKind } from '../../../shared/api'

interface Props {
  book: Book
  tags: Tag[]
  onClose: () => void
  onUpdate: (book: Book) => void
  onRemove: () => void
  onCreateTag: (name: string, color?: string) => Promise<Tag>
  onOpen: (reader: ReaderKind) => void
  /** 网课：用浏览器打开网址 */
  onOpenUrl: () => void
  onError: (msg: string) => void
  /** 打开全屏笔记汇总页 */
  onOpenNotes: () => void
  /**
   * 窄栏（笔记）模式。
   * 这时笔记输入框固定在面板底部，边读边记不用滚动去找。
   */
  compact?: boolean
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
  chapterIndex: number
  customChapter: string
  page: number
  totalPages: number
  /** 网课：已看 / 总量 */
  current: number
  total: number
  /** 网课：进度单位 */
  unit: string
}

/** 从书籍取出表单初值 */
function formOf(book: Book): ProgressForm {
  return {
    title: book.meta.title,
    author: book.meta.author,
    // 存下来的百分比和页码都原样显示，
    // 只有用户改动其中一个时才会触发换算，避免老数据被悄悄改掉
    percent: book.progress.percent,
    chapterIndex: book.progress.chapterIndex,
    customChapter: book.progress.customChapter ?? '',
    page: book.progress.page ?? 1,
    totalPages: book.meta.totalPages ?? 0,
    current: book.progress.current ?? 0,
    total: book.progress.total ?? 0,
    unit: book.progressUnit ?? ''
  }
}

/** 比较两个表单是否有差异 */
function formChanged(a: ProgressForm, b: ProgressForm): boolean {
  return (
    a.title.trim() !== b.title.trim() ||
    a.author.trim() !== b.author.trim() ||
    a.chapterIndex !== b.chapterIndex ||
    a.customChapter.trim() !== b.customChapter.trim() ||
    a.page !== b.page ||
    a.totalPages !== b.totalPages ||
    a.percent !== b.percent ||
    a.current !== b.current ||
    a.total !== b.total ||
    a.unit !== b.unit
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
  onOpenUrl,
  onError,
  onOpenNotes,
  compact = false
}: Props) {
  const [form, setForm] = useState<ProgressForm>(() => formOf(book))
  const [newTagName, setNewTagName] = useState('')
  const [confirmRemove, setConfirmRemove] = useState(false)
  // 「复制网址」按钮的成功反馈：复制后文字变成「已复制」
  const [copied, setCopied] = useState(false)
  const copyTimer = useRef<number | null>(null)
  const { register } = useUnsaved()

  // 切换书籍时重置表单
  useEffect(() => {
    setForm(formOf(book))
    setConfirmRemove(false)
    setCopied(false)
  }, [book.id])

  // 组件卸载时清掉定时器
  useEffect(() => {
    return () => {
      if (copyTimer.current) window.clearTimeout(copyTimer.current)
    }
  }, [])

  /** 复制网址，成功后按钮文字变成「已复制」 */
  const copyUrl = async () => {
    if (!book.url) return
    const ok = await copyText(book.url)
    if (!ok) {
      onError('复制失败，请手动选中网址复制')
      return
    }
    setCopied(true)
    if (copyTimer.current) window.clearTimeout(copyTimer.current)
    copyTimer.current = window.setTimeout(() => setCopied(false), 2000)
  }

  const chapters = book.meta.chapters

  // 更新某个字段
  const set = <K extends keyof ProgressForm>(key: K, value: ProgressForm[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }))

  /** 是否被改动过 —— 决定要不要显示「保存 / 取消」 */
  const dirty = formChanged(form, formOf(book))

  /**
   * 拖动进度条改百分比。
   * 如果填了总页数，页码跟着百分比一起算出来。
   */
  const setPercent = (percent: number) => {
    const p = Math.max(0, Math.min(100, percent))
    setForm((prev) => {
      // 网课：按「已看 / 总量」换算
      if (prev.total > 0) {
        const current = computeCurrentFromPercent(p, prev.total)
        return { ...prev, percent: p, current }
      }
      if (!prev.totalPages || prev.totalPages <= 0) return { ...prev, percent: p }
      const page = computePageFromPercent(p, prev.totalPages)
      return { ...prev, percent: p, page }
    })
  }

  /**
   * 改页码。
   * 如果填了总页数，百分比跟着页码一起算出来。
   */
  const setPage = (page: number) => {
    setForm((prev) => {
      const clamped = Math.max(1, prev.totalPages ? Math.min(prev.totalPages, page) : page)
      const pct = computeAutoPercent(clamped, prev.totalPages)
      return { ...prev, page: clamped, percent: pct ?? prev.percent }
    })
  }

  /** 改总页数，页码不能超过它 */
  const setTotalPages = (totalPages: number) => {
    setForm((prev) => {
      const total = Math.max(0, totalPages)
      const page = total > 0 ? Math.min(prev.page || 1, total) : prev.page
      const pct = computeAutoPercent(page, total)
      return { ...prev, totalPages: total, page, percent: pct ?? prev.percent }
    })
  }

  /** 网课：改「已看」 */
  const setCurrent = (current: number) => {
    setForm((prev) => {
      const clamped = Math.max(0, prev.total ? Math.min(prev.total, current) : current)
      const pct = computeRatioPercent(clamped, prev.total)
      return { ...prev, current: clamped, percent: pct ?? prev.percent }
    })
  }

  /** 网课：改总量 */
  const setTotal = (total: number) => {
    setForm((prev) => {
      const t = Math.max(0, total)
      const current = t > 0 ? Math.min(prev.current, t) : prev.current
      const pct = computeRatioPercent(current, t)
      return { ...prev, total: t, current, percent: pct ?? prev.percent }
    })
  }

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
      // 网课的进度单位单独存（不在 meta 里）
      if (book.kind === 'web' && form.unit !== (book.progressUnit ?? '')) {
        await window.api.books.updateUnit(book.id, form.unit)
      }
      const updated = await window.api.books.updateProgress(book.id, {
        percent: form.percent,
        chapterIndex: form.chapterIndex,
        customChapter: form.customChapter.trim() || undefined,
        page: form.page || undefined,
        current: form.total > 0 ? form.current : undefined,
        total: form.total > 0 ? form.total : undefined,
        lastReadAt: new Date().toISOString()
      })
      onUpdate(updated)
    } catch (err) {
      onError(err instanceof Error ? err.message : '保存失败')
    }
  }

  // 进度改了但没保存时，登记到「未保存」列表里
  const saveRef = useRef(save)
  saveRef.current = save
  useEffect(() => {
    if (!dirty) return
    return register({
      label: '进度修改',
      save: async () => {
        await saveRef.current()
      }
    })
  }, [dirty, register])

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
    if (!book.progress.lastReadAt) return '还没开始'
    const d = new Date(book.progress.lastReadAt)
    return `上次进行：${d.toLocaleString('zh-CN', {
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
        <span className="detail-header-title">{KIND_LABELS[book.kind]}详情</span>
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
                placeholder="标题"
              />
              <input
                className="input"
                value={form.author}
                onChange={(e) => set('author', e.target.value)}
                placeholder="作者"
              />
              <div className="detail-submeta">
                {book.format
                  ? book.format.toUpperCase()
                  : KIND_LABELS[book.kind]}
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
          {book.kind === 'web' ? (
            <>
              <button className="btn btn-sm btn-primary" onClick={onOpenUrl}>
                打开网页
              </button>
              {book.url && (
                <button
                  className={`btn btn-sm btn-ghost ${copied ? 'copied' : ''}`}
                  onClick={() => void copyUrl()}
                  title="复制网址"
                >
                  {copied ? '已复制' : '复制网址'}
                </button>
              )}
            </>
          ) : book.kind === 'paper' ? (
            <span className="detail-actions-hint">纸质书没有文件，进度按页码记录</span>
          ) : (
            <>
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
            </>
          )}
        </div>

        {/* 进度 */}
        <section className="section">
          <h3 className="section-title">进度</h3>

          <div className="progress-editor">
            {/* 百分比 + 页码：合在一起，双向联动 */}
            <div className="field">
              <label className="field-label">
                进度
                <span className="field-hint-inline">
                  {book.kind === 'web'
                    ? '（拖动滑块或改「已看」都行）'
                    : '（拖动滑块或改页码都行）'}
                </span>
              </label>
              <div className="percent-row">
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={0.5}
                  value={form.percent}
                  onChange={(e) => setPercent(Number(e.target.value))}
                  className="slider"
                />
                <input
                  type="number"
                  className="input input-num"
                  value={form.percent}
                  min={0}
                  max={100}
                  step={0.5}
                  onChange={(e) => setPercent(Number(e.target.value))}
                />
                <span className="percent-unit">%</span>
              </div>

              {book.kind === 'web' ? (
                /* 网课：已看 / 总量 + 单位 */
                <>
                  <div className="page-row">
                    <input
                      type="number"
                      className="input input-num"
                      value={form.current || ''}
                      min={0}
                      placeholder="已看"
                      onChange={(e) => setCurrent(Number(e.target.value))}
                    />
                    <span className="page-sep">/</span>
                    <input
                      type="number"
                      className="input input-num"
                      value={form.total || ''}
                      min={0}
                      placeholder="总量"
                      onChange={(e) => setTotal(Number(e.target.value))}
                    />
                    <input
                      className="input input-unit"
                      value={form.unit}
                      placeholder="单位"
                      onChange={(e) => set('unit', e.target.value)}
                      title="进度的单位，比如「集」「章」「分钟」"
                    />
                  </div>
                  <div className="field-hint">
                    {form.total > 0
                      ? '拖动滑块会同步换算「已看」的数量'
                      : '填了总量就能自动换算；单位自己写，比如「集」「分钟」'}
                  </div>
                </>
              ) : (
                <>
                  <div className="page-row">
                    <input
                      type="number"
                      className="input input-num"
                      value={form.page || ''}
                      min={1}
                      placeholder="当前页"
                      onChange={(e) => setPage(Number(e.target.value))}
                    />
                    <span className="page-sep">/</span>
                    <input
                      type="number"
                      className="input input-num"
                      value={form.totalPages || ''}
                      min={1}
                      placeholder="总页数"
                      onChange={(e) => setTotalPages(Number(e.target.value))}
                    />
                    <span className="page-hint">
                      {form.totalPages > 0
                        ? '拖动滑块会同步换算页码'
                        : '填了总页数就能自动换算'}
                    </span>
                  </div>

                  <div className="quick-buttons">
                    {[10, 25, 50, 75, 100].map((p) => (
                      <button key={p} className="btn btn-sm" onClick={() => setPercent(p)}>
                        {p}%
                      </button>
                    ))}
                  </div>

                  {book.format === 'epub' && (
                    <div className="field-hint">
                      EPUB 没有真实页码，总页数需要自己填；不填就只能手动调百分比
                    </div>
                  )}
                </>
              )}
            </div>

            {/* 自填章节 */}
            <div className="field">
              <label className="field-label">
                {book.kind === 'web' ? '当前小节' : '当前章节'}
                <span className="field-hint-inline">（自填会覆盖目录里的章节名）</span>
              </label>
              <input
                className="input input-block"
                value={form.customChapter}
                placeholder={
                  book.kind === 'web'
                    ? '例如：第 3 讲 函数式组件'
                    : '例如：第三章 造形的要素'
                }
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
          <h3 className="section-title">状态</h3>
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

        {/* 笔记 */}
        <NotesSection
          book={book}
          onUpdate={onUpdate}
          onError={onError}
          onOpenFull={onOpenNotes}
          compact={compact}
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
          <h3 className="section-title">{book.kind === 'web' ? '网址' : '文件'}</h3>
          {book.kind === 'web' ? (
            <div className="file-path web-url" title={book.url}>
              {book.url ?? '—'}
            </div>
          ) : book.filePath ? (
            <div className="file-path" title={book.filePath}>
              {book.filePath}
            </div>
          ) : (
            <div className="field-hint">纸质书没有文件，只记录进度</div>
          )}
          <div className="detail-submeta">
            添加于 {new Date(book.addedAt).toLocaleDateString('zh-CN')}
          </div>
        </section>

        <section className="section">
          {confirmRemove ? (
            <div className="confirm-row">
              <span>确定要移除这个条目吗？（不会删除原文件）</span>
              <button className="btn btn-danger btn-sm" onClick={onRemove}>
                确认移除
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => setConfirmRemove(false)}>
                取消
              </button>
            </div>
          ) : (
            <button className="btn btn-ghost btn-sm" onClick={() => setConfirmRemove(true)}>
              从内容库移除
            </button>
          )}
        </section>
      </div>

      {/* 窄栏（笔记）模式：输入框吸在面板底部，随时可以粘贴记笔记 */}
      {compact && (
        <div className="detail-note-dock">
          <NoteComposer book={book} onUpdate={onUpdate} onError={onError} />
        </div>
      )}
    </div>
  )
}

/** 笔记区块（详情面板内的紧凑版） */
function NotesSection({
  book,
  onUpdate,
  onError,
  onOpenFull,
  compact = false
}: {
  book: Book
  onUpdate: (book: Book) => void
  onError: (msg: string) => void
  /** 打开全屏笔记汇总页 */
  onOpenFull: () => void
  /** 窄栏模式：输入框固定在面板底部，不在这里渲染 */
  compact?: boolean
}) {
  const notes = book.notes ?? []

  return (
    <section className="section">
      <h3 className="section-title">
        笔记 <span className="section-count">{notes.length} 条</span>
        <button className="section-title-action" onClick={onOpenFull}>
          汇总查看
        </button>
      </h3>

      {compact ? null : (
        <NoteComposer book={book} onUpdate={onUpdate} onError={onError} />
      )}

      {notes.length === 0 ? (
        <div className="field-empty">还没有笔记</div>
      ) : (
        <NoteGroups book={book} notes={notes} onUpdate={onUpdate} onError={onError} />
      )}
    </section>
  )
}
