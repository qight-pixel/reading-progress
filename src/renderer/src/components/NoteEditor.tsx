import { useState } from 'react'
import type { Book, Note } from '../../../shared/types'
import {
  defaultPositionFor,
  formatNoteTime,
  fromNote,
  groupNotes,
  toLocation,
  type NoteLocDraft
} from './notes'

/**
 * 笔记位置输入区。
 * 两块都用文字标明用途，避免混淆：
 * - 自填位置：手写章节名，没有目录时也能用
 * - 目录章节：从这本书解析出来的目录里选
 */
function NoteLocationFields({
  loc,
  setLoc,
  chapters
}: {
  loc: NoteLocDraft
  setLoc: (v: NoteLocDraft) => void
  chapters: Book['meta']['chapters']
}) {
  const hasChapters = chapters.length > 0
  return (
    <div className="note-loc-inline">
      <div className="note-loc-row">
        <label className="note-loc-label" title="手动写下这条笔记在哪个位置">
          自填位置
        </label>
        <input
          className="input input-block"
          value={loc.customChapter}
          placeholder="手动写章节名，例如：第三章 造形的要素"
          onChange={(e) => setLoc({ ...loc, customChapter: e.target.value })}
        />
      </div>
      {hasChapters && (
        <div className="note-loc-row">
          <label className="note-loc-label" title="从这本书的目录里选择一个章节">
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
          : '这本书没有识别到目录，请手动填写位置'}
      </div>
    </div>
  )
}

/** 单条笔记：展示态 / 编辑态 */
export function NoteItem({
  book,
  note,
  onUpdate,
  onError,
  compact = false
}: {
  book: Book
  note: Note
  onUpdate: (book: Book) => void
  onError: (msg: string) => void
  /** 紧凑模式：汇总页里隐藏部分操作 */
  compact?: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(note.text)
  const [loc, setLoc] = useState<NoteLocDraft>(fromNote(note))

  const chapters = book.meta.chapters

  const save = async () => {
    const trimmed = text.trim()
    if (!trimmed) {
      onError('笔记内容不能为空')
      return
    }
    try {
      const updated = await window.api.notes.update(book.id, note.id, trimmed, toLocation(loc))
      onUpdate(updated)
      setEditing(false)
    } catch (err) {
      onError(err instanceof Error ? err.message : '修改笔记失败')
    }
  }

  const remove = async () => {
    try {
      const updated = await window.api.notes.remove(book.id, note.id)
      onUpdate(updated)
    } catch (err) {
      onError(err instanceof Error ? err.message : '删除笔记失败')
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
        />
        <NoteLocationFields loc={loc} setLoc={setLoc} chapters={chapters} />
        <div className="note-actions">
          <button className="btn btn-sm btn-primary" onClick={save}>
            保存
          </button>
          <button
            className="btn btn-sm btn-ghost"
            onClick={() => {
              setEditing(false)
              setText(note.text)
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
      <div className="note-text">{note.text}</div>
      <div className="note-meta">
        <span>{formatNoteTime(note.createdAt)}</span>
        {note.chapterTitle && <span className="note-loc">{note.chapterTitle}</span>}
      </div>
      <div className="note-actions">
        <button
          className="btn btn-sm btn-ghost"
          onClick={() => {
            setEditing(true)
            setText(note.text)
            setLoc(fromNote(note))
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

/** 按章节分组的笔记列表 */
export function NoteGroups({
  book,
  notes,
  onUpdate,
  onError
}: {
  book: Book
  notes: Note[]
  onUpdate: (book: Book) => void
  onError: (msg: string) => void
}) {
  const groups = groupNotes(notes)
  return (
    <div className="note-list">
      {groups.map((g) => (
        <div key={g.title} className="note-group">
          <div className="note-group-title">
            {g.title}
            <span className="note-group-count">{g.notes.length}</span>
          </div>
          {g.notes.map((n) => (
            <NoteItem
              key={n.id}
              book={book}
              note={n}
              onUpdate={onUpdate}
              onError={onError}
            />
          ))}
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
  if (lastBookId !== book.id) {
    setLastBookId(book.id)
    setLoc(defaultPositionFor(book))
  }

  const chapters = book.meta.chapters

  const add = async () => {
    const text = draft.trim()
    if (!text) return
    try {
      const updated = await window.api.notes.add(book.id, text, toLocation(loc))
      onUpdate(updated)
      setDraft('')
      // 位置保持不变，方便连续记多条
    } catch (err) {
      onError(err instanceof Error ? err.message : '添加笔记失败')
    }
  }

  return (
    <div className="note-add">
      <textarea
        className="textarea"
        placeholder="记下你的想法…"
        value={draft}
        rows={3}
        onChange={(e) => setDraft(e.target.value)}
      />
      <NoteLocationFields loc={loc} setLoc={setLoc} chapters={chapters} />
      <div className="note-add-actions">
        <button className="btn btn-primary btn-sm" onClick={add} disabled={!draft.trim()}>
          添加笔记
        </button>
      </div>
    </div>
  )
}
