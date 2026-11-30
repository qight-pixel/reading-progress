import { useEffect, useRef, useState } from 'react'
import type { Book, Note } from '../../../shared/types'
import { moveItem } from '../../../shared/tags'
import { ImageLightbox } from './ImageLightbox'
import { useUnsaved } from './unsaved'
import {
  defaultPositionFor,
  formatNoteTime,
  fromNote,
  groupNotes,
  toLocation,
  type NoteLocDraft
} from './notes'
import { highlightParts } from './note-search'

/**
 * 笔记位置输入区。
 * 两块都用文字标明用途，避免混淆：
 * - 自填位置：手写章节名，没有目录时也能用
 * - 目录章节：从这本书解析出来的目录里选
 */
function NoteLocationFields({
  loc,
  setLoc,
  chapters,
  isWeb
}: {
  loc: NoteLocDraft
  setLoc: (v: NoteLocDraft) => void
  chapters: Book['meta']['chapters']
  /** 网课没有目录，位置统一叫「小节」 */
  isWeb?: boolean
}) {
  const hasChapters = chapters.length > 0
  return (
    <div className="note-loc-inline">
      <div className="note-loc-row">
        <label className="note-loc-label" title="手动写下这条笔记在哪个位置">
          {isWeb ? '小节' : '自填位置'}
        </label>
        <input
          className="input input-block"
          value={loc.customChapter}
          placeholder={
            isWeb ? '例如：第 3 讲 函数式组件' : '手动写章节名，例如：第三章 造形的要素'
          }
          onChange={(e) => setLoc({ ...loc, customChapter: e.target.value })}
        />
      </div>
      {hasChapters && (
        <div className="note-loc-row">
          <label className="note-loc-label" title="从这个条目的目录里选择一个章节">
            目录章节
          </label>
          <select
            className="select select-full"
            value={loc.chapterIndex}
            onChange={(e) =>
              setLoc({ ...loc, chapterIndex: Number(e.target.value), customChapter: '' })
            }
          >
            <option value={-1}>不指定章节</option>
            {chapters.map((c, i) => (
              <option key={`${c.title}-${i}`} value={i}>
                {c.page ? `${c.page}. ` : ''}
                {c.title}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="note-loc-tip">
        {hasChapters
          ? '两个填一个就行；「自填位置」优先，用于目录缺失或不准确的情况'
          : isWeb
            ? '写下这条笔记对应的小节或时间点，方便以后找'
            : '这个条目没有识别到目录，请手动填写位置'}
      </div>
    </div>
  )
}

/** 笔记里贴的图片列表 */
function NoteImages({
  images,
  onRemove
}: {
  images: string[]
  onRemove?: (index: number) => void
}) {
  // 正在放大查看的图片
  const [zoomed, setZoomed] = useState<string | null>(null)
  if (!images.length) return null
  return (
    <>
      <div className="note-images">
        {images.map((src, i) => (
          <div key={`${src}-${i}`} className="note-image">
            <img
              src={src}
              alt="笔记图片"
              title="点击放大查看"
              onClick={() => setZoomed(src)}
            />
            {onRemove && (
              <button
                className="note-image-remove"
                onClick={() => onRemove(i)}
                title="移除这张图片"
              >
                ✕
              </button>
            )}
          </div>
        ))}
      </div>
      {zoomed && <ImageLightbox src={zoomed} onClose={() => setZoomed(null)} />}
    </>
  )
}

/**
 * 从剪贴板事件里找出图片。
 * 找到就把 data URL 交给 onImage，等图片读完后回调。
 * 返回 true 表示这个事件里有图片（调用方应该 preventDefault）。
 */
function hasClipboardImage(
  e: React.ClipboardEvent,
  onImage: (dataUrl: string) => void
): boolean {
  const items = e.clipboardData?.items
  if (!items) return false
  for (const item of items) {
    if (item.type.startsWith('image/')) {
      const file = item.getAsFile()
      if (file) {
        const reader = new FileReader()
        reader.onload = () => onImage(reader.result as string)
        reader.readAsDataURL(file)
        return true
      }
    }
  }
  return false
}

/** 单条笔记：展示态 / 编辑态 */
export function NoteItem({
  book,
  note,
  onUpdate,
  onError,
  compact = false,
  highlight = []
}: {
  book: Book
  note: Note
  onUpdate: (book: Book) => void
  onError: (msg: string) => void
  /** 紧凑模式：汇总页里隐藏部分操作 */
  compact?: boolean
  /** 搜索关键词，命中的词会在正文里高亮 */
  highlight?: string[]
}) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(note.text)
  const [loc, setLoc] = useState<NoteLocDraft>(fromNote(note))
  const [images, setImages] = useState<string[]>(note.images ?? [])
  const { register } = useUnsaved()

  const chapters = book.meta.chapters

  const save = async () => {
    const trimmed = text.trim()
    if (!trimmed && !images.length) {
      onError('笔记内容不能为空')
      return
    }
    try {
      const updated = await window.api.notes.update(
        book.id,
        note.id,
        trimmed,
        toLocation(loc),
        images
      )
      onUpdate(updated)
      setEditing(false)
    } catch (err) {
      onError(err instanceof Error ? err.message : '修改笔记失败')
    }
  }

  // 正在编辑且内容改过，登记到「未保存」列表里
  const edited = text.trim() !== note.text.trim()
  const saveRef = useRef(save)
  saveRef.current = save
  useEffect(() => {
    if (!editing || !edited) return
    return register({
      label: '笔记修改',
      save: async () => {
        await saveRef.current()
      }
    })
  }, [editing, edited, register])

  const remove = async () => {
    try {
      const updated = await window.api.notes.remove(book.id, note.id)
      onUpdate(updated)
    } catch (err) {
      onError(err instanceof Error ? err.message : '删除笔记失败')
    }
  }

  /** 往编辑态里加一张图 */
  const addImage = async (dataUrl: string) => {
    try {
      const path = await window.api.notes.saveImage(dataUrl)
      setImages((prev) => [...prev, path])
    } catch (err) {
      onError(err instanceof Error ? err.message : '添加图片失败')
    }
  }
  if (editing) {
    return (
      <div className="note-item">
        <textarea
          className="textarea"
          value={text}
          rows={3}
          autoFocus
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => {
            if (hasClipboardImage(e, (d) => void addImage(d))) e.preventDefault()
          }}
        />
        <NoteImages images={images} onRemove={(i) => setImages((p) => p.filter((_, j) => j !== i))} />
        <div className="note-image-actions">
          <button
            className="btn btn-sm btn-ghost"
            onClick={async () => {
              try {
                const paths = await window.api.notes.pickImages()
                if (paths.length) setImages((prev) => [...prev, ...paths])
              } catch (err) {
                onError(err instanceof Error ? err.message : '选择图片失败')
              }
            }}
          >
            添加图片
          </button>
        </div>
        <NoteLocationFields loc={loc} setLoc={setLoc} chapters={chapters} isWeb={book.kind === 'web'} />
        <div className="note-actions">
          <button className="btn btn-sm btn-primary" onClick={save}>
            保存
          </button>
          <button
            className="btn btn-sm btn-ghost"
            onClick={() => {
              setEditing(false)
              setText(note.text)
              setImages(note.images ?? [])
            }}
          >
            取消
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="note-item">
      <div className="note-text">
        {highlight.length ? (
          <HighlightedText text={note.text} words={highlight} />
        ) : (
          note.text
        )}
      </div>
      <NoteImages images={note.images ?? []} />
      <div className="note-meta">
        <span>{formatNoteTime(note.createdAt)}</span>
        {note.chapterTitle && (
          <span className="note-loc">
            {highlight.length ? (
              <HighlightedText text={note.chapterTitle} words={highlight} />
            ) : (
              note.chapterTitle
            )}
          </span>
        )}
      </div>
      <div className="note-actions">
        <button
          className="btn btn-sm btn-ghost"
          onClick={() => {
            setEditing(true)
            setText(note.text)
            setLoc(fromNote(note))
            setImages(note.images ?? [])
          }}
        >
          编辑
        </button>
        {!compact && (
          <button className="btn btn-sm btn-ghost danger" onClick={remove}>
            删除
          </button>
        )}
      </div>
    </div>
  )
}

/**
 * 带高亮的文本。
 * 把命中的关键词包在 <mark> 里。
 */
export function HighlightedText({ text, words }: { text: string; words: string[] }) {
  const parts = highlightParts(text, words)
  return (
    <>
      {parts.map((p, i) =>
        p.hit ? <mark key={i} className="note-highlight">{p.text}</mark> : <span key={i}>{p.text}</span>
      )}
    </>
  )
}

/**
 * 按章节分组的笔记列表。
 * 每组内部支持拖拽排序（默认还是按时间倒序，拖过才按手动顺序）。
 */
export function NoteGroups({
  book,
  notes,
  onUpdate,
  onError,
  highlight = []
}: {
  book: Book
  notes: Note[]
  onUpdate: (book: Book) => void
  onError: (msg: string) => void
  /** 搜索关键词，命中的词会在正文里高亮 */
  highlight?: string[]
}) {
  const groups = groupNotes(notes)
  return (
    <div className="note-list">
      {groups.map((g) => (
        <NoteGroupBlock
          key={g.title}
          book={book}
          title={g.title}
          notes={g.notes}
          onUpdate={onUpdate}
          onError={onError}
          highlight={highlight}
        />
      ))}
    </div>
  )
}

/** 一个章节组，组内笔记可拖拽排序 */
function NoteGroupBlock({
  book,
  title,
  notes,
  onUpdate,
  onError,
  highlight = []
}: {
  book: Book
  title: string
  notes: Note[]
  onUpdate: (book: Book) => void
  onError: (msg: string) => void
  /** 搜索关键词，命中的词会在正文里高亮 */
  highlight?: string[]
}) {
  // 正在被拖动的笔记 id
  const dragId = useRef<string | null>(null)
  // 拖动经过的目标位置（显示插入指示线）
  const [overIndex, setOverIndex] = useState<number | null>(null)
  // 拖动源的下标（仅用于样式）
  const [dragIndex, setDragIndex] = useState<number | null>(null)

  const handleDrop = async (index: number) => {
    const id = dragId.current
    dragId.current = null
    setDragIndex(null)
    setOverIndex(null)
    if (!id) return
    const ids = notes.map((n) => n.id)
    const fromIdx = ids.indexOf(id)
    if (fromIdx < 0) return
    // 拖到哪个位置就插到哪个位置（占住目标的位置）
    const next = moveItem(ids, fromIdx, index)
    if (next.join() === ids.join()) return
    try {
      const updated = await window.api.notes.reorder(book.id, next)
      onUpdate(updated)
    } catch (err) {
      onError(err instanceof Error ? err.message : '排序保存失败')
    }
  }

  return (
    <div className="note-group">
      <div className="note-group-title">
        {title}
        <span className="note-group-count">{notes.length}</span>
      </div>
      {notes.map((n, i) => (
        <div
          key={n.id}
          className={`note-row ${overIndex === i ? 'drag-over' : ''} ${
            dragIndex === i ? 'dragging' : ''
          }`}
          draggable
          onDragStart={(e) => {
            dragId.current = n.id
            setDragIndex(i)
            e.dataTransfer.effectAllowed = 'move'
            e.dataTransfer.setData('text/plain', n.id)
          }}
          onDragOver={(e) => {
            e.preventDefault()
            e.dataTransfer.dropEffect = 'move'
            if (overIndex !== i) setOverIndex(i)
          }}
          onDrop={(e) => {
            e.preventDefault()
            void handleDrop(i)
          }}
          onDragEnd={() => {
            dragId.current = null
            setDragIndex(null)
            setOverIndex(null)
          }}
        >
          <span className="drag-handle note-drag-handle" title="拖拽排序（仅在本章节内）">
            ⠿
          </span>
          <NoteItem
            book={book}
            note={n}
            onUpdate={onUpdate}
            onError={onError}
            highlight={highlight}
          />
        </div>
      ))}
    </div>
  )
}

/** 新建笔记的输入框 */
export function NoteComposer({
  book,
  onUpdate,
  onError
}: {
  book: Book
  onUpdate: (book: Book) => void
  onError: (msg: string) => void
}) {
  const [draft, setDraft] = useState('')
  // 默认用「上次写笔记的位置」，没有就用当前阅读进度
  const [loc, setLoc] = useState<NoteLocDraft>(defaultPositionFor(book))
  // 记住上一次的位置，切换书时重置
  const [lastBookId, setLastBookId] = useState(book.id)
  const [images, setImages] = useState<string[]>([])
  const { register } = useUnsaved()

  if (lastBookId !== book.id) {
    setLastBookId(book.id)
    setLoc(defaultPositionFor(book))
    setImages([])
  }

  const chapters = book.meta.chapters

  /** 加一张图（data URL，来自粘贴或拖拽） */
  const addDataUrl = async (dataUrl: string) => {
    try {
      const path = await window.api.notes.saveImage(dataUrl)
      setImages((prev) => [...prev, path])
    } catch (err) {
      onError(err instanceof Error ? err.message : '添加图片失败')
    }
  }

  const add = async () => {
    const text = draft.trim()
    if (!text && !images.length) return
    try {
      const updated = await window.api.notes.add(book.id, text, toLocation(loc), images)
      onUpdate(updated)
      setDraft('')
      setImages([])
      // 位置保持不变，方便连续记多条
    } catch (err) {
      onError(err instanceof Error ? err.message : '添加笔记失败')
    }
  }

  // 写了内容但没提交时，登记到「未保存」列表里
  const hasDraft = draft.trim().length > 0 || images.length > 0
  const addRef = useRef(add)
  useEffect(() => {
    if (!hasDraft) return
    return register({
      label: '笔记草稿',
      save: async () => {
        await addRef.current()
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasDraft, register])

  /** 拖拽图片文件到输入区 */
  const onDropFiles = async (e: React.DragEvent) => {
    const files = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'))
    if (!files.length) return
    e.preventDefault()
    try {
      // 通过 IPC 把文件读成 data URL，再存进缓存
      const dataUrls = await Promise.all(
        files.map(
          (f) =>
            new Promise<string>((resolve, reject) => {
              const reader = new FileReader()
              reader.onload = () => resolve(reader.result as string)
              reader.onerror = () => reject(new Error('读取图片失败'))
              reader.readAsDataURL(f)
            })
        )
      )
      for (const d of dataUrls) await addDataUrl(d)
    } catch (err) {
      onError(err instanceof Error ? err.message : '添加图片失败')
    }
  }

  return (
    <div className="note-add" onDragOver={(e) => e.preventDefault()} onDrop={onDropFiles}>
      <textarea
        className="textarea"
        placeholder="记下你的想法…（可以直接粘贴截图）"
        value={draft}
        rows={3}
        onChange={(e) => setDraft(e.target.value)}
        onPaste={(e) => {
          if (hasClipboardImage(e, (d) => void addDataUrl(d))) e.preventDefault()
        }}
      />
      <NoteImages images={images} onRemove={(i) => setImages((p) => p.filter((_, j) => j !== i))} />
      <div className="note-add-actions">
        <button
          className="btn btn-sm btn-ghost"
          onClick={async () => {
            try {
              const paths = await window.api.notes.pickImages()
              if (paths.length) setImages((prev) => [...prev, ...paths])
            } catch (err) {
              onError(err instanceof Error ? err.message : '选择图片失败')
            }
          }}
        >
          添加图片
        </button>
        <button className="btn btn-primary btn-sm" onClick={add} disabled={!draft.trim() && !images.length}>
          添加笔记
        </button>
      </div>
      <NoteLocationFields loc={loc} setLoc={setLoc} chapters={chapters} isWeb={book.kind === 'web'} />
    </div>
  )
}
