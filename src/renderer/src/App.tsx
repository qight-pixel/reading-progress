import { useCallback, useEffect, useMemo, useState } from 'react'
import type { AppData, Book, ReadingStatus } from '../../shared/types'
import { READING_STATUSES, STATUS_COLORS, STATUS_LABELS } from '../../shared/types'
import { BookCard } from './components/BookCard'
import { BookDetail } from './components/BookDetail'
import { TagManager } from './components/TagManager'

type SortKey = 'recent' | 'added' | 'title' | 'progress'

export default function App() {
  const [data, setData] = useState<AppData>({ version: 1, books: [], tags: [] })
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<ReadingStatus | 'all'>('all')
  const [activeTagIds, setActiveTagIds] = useState<string[]>([])
  const [sortKey, setSortKey] = useState<SortKey>('recent')
  const [showTagManager, setShowTagManager] = useState(false)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    const next = await window.api.books.list()
    setData(next)
    return next
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast(null), 2600)
  }, [])

  const handleAdd = useCallback(async () => {
    const filePath = await window.api.meta.pickFile()
    if (!filePath) return
    setBusy(true)
    try {
      const book = await window.api.books.add(filePath)
      await refresh()
      setSelectedId(book.id)
      showToast(`已添加《${book.meta.title}》`)
    } catch (err) {
      showToast(err instanceof Error ? err.message : '添加失败')
    } finally {
      setBusy(false)
    }
  }, [refresh, showToast])

  const handleRemove = useCallback(
    async (id: string) => {
      await window.api.books.remove(id)
      if (selectedId === id) setSelectedId(null)
      await refresh()
      showToast('已从书架移除')
    },
    [refresh, selectedId, showToast]
  )

  const handleUpdate = useCallback(
    async (updated: Book) => {
      setData((prev) => ({
        ...prev,
        books: prev.books.map((b) => (b.id === updated.id ? updated : b))
      }))
    },
    []
  )

  const handleTagCreate = useCallback(
    async (name: string, color?: string) => {
      const tag = await window.api.tags.create(name, color)
      await refresh()
      return tag
    },
    [refresh]
  )

  const handleTagRemove = useCallback(
    async (id: string) => {
      await window.api.tags.remove(id)
      setActiveTagIds((prev) => prev.filter((t) => t !== id))
      await refresh()
    },
    [refresh]
  )

  const filteredBooks = useMemo(() => {
    const q = query.trim().toLowerCase()
    let list = data.books.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false
      if (activeTagIds.length > 0 && !activeTagIds.every((t) => b.tagIds.includes(t))) {
        return false
      }
      if (!q) return true
      return (
        b.meta.title.toLowerCase().includes(q) ||
        b.meta.author.toLowerCase().includes(q)
      )
    })

    list = [...list].sort((a, b) => {
      switch (sortKey) {
        case 'recent':
          return (
            (b.progress.lastReadAt ?? '').localeCompare(a.progress.lastReadAt ?? '') ||
            b.updatedAt.localeCompare(a.updatedAt)
          )
        case 'added':
          return b.addedAt.localeCompare(a.addedAt)
        case 'title':
          return a.meta.title.localeCompare(b.meta.title, 'zh-CN')
        case 'progress':
          return b.progress.percent - a.progress.percent
      }
    })

    return list
  }, [data.books, query, statusFilter, activeTagIds, sortKey])

  const selected = data.books.find((b) => b.id === selectedId) ?? null

  const counts = useMemo(() => {
    const map = new Map<ReadingStatus | 'all', number>()
    map.set('all', data.books.length)
    for (const s of READING_STATUSES) {
      map.set(s, data.books.filter((b) => b.status === s).length)
    }
    return map
  }, [data.books])

  return (
    <div className="app">
      <header className="titlebar">
        <div className="titlebar-drag" />
        <div className="titlebar-content">
          <h1 className="app-title">阅读进度记录</h1>
          <div className="toolbar">
            <input
              className="search-input"
              placeholder="搜索书名或作者…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              className="select"
              value={sortKey}
              onChange={(e) => setSortKey(e.target.value as SortKey)}
            >
              <option value="recent">最近阅读</option>
              <option value="added">添加时间</option>
              <option value="title">书名</option>
              <option value="progress">阅读进度</option>
            </select>
            <button className="btn" onClick={() => setShowTagManager(true)}>
              标签管理
            </button>
            <button className="btn btn-primary" onClick={handleAdd} disabled={busy}>
              {busy ? '解析中…' : '+ 添加书籍'}
            </button>
          </div>
        </div>
      </header>

      <div className="body">
        <aside className="sidebar">
          <div className="filter-group">
            <button
              className={`filter-item ${statusFilter === 'all' ? 'active' : ''}`}
              onClick={() => setStatusFilter('all')}
            >
              <span>全部</span>
              <span className="count">{counts.get('all') ?? 0}</span>
            </button>
            {READING_STATUSES.map((s) => (
              <button
                key={s}
                className={`filter-item ${statusFilter === s ? 'active' : ''}`}
                onClick={() => setStatusFilter(s)}
              >
                <span className="dot" style={{ background: STATUS_COLORS[s] }} />
                <span>{STATUS_LABELS[s]}</span>
                <span className="count">{counts.get(s) ?? 0}</span>
              </button>
            ))}
          </div>

          {data.tags.length > 0 && (
            <div className="filter-group">
              <div className="filter-title">标签</div>
              {data.tags.map((t) => (
                <button
                  key={t.id}
                  className={`filter-item ${activeTagIds.includes(t.id) ? 'active' : ''}`}
                  onClick={() =>
                    setActiveTagIds((prev) =>
                      prev.includes(t.id) ? prev.filter((x) => x !== t.id) : [...prev, t.id]
                    )
                  }
                >
                  <span className="dot" style={{ background: t.color }} />
                  <span>{t.name}</span>
                  <span className="count">
                    {data.books.filter((b) => b.tagIds.includes(t.id)).length}
                  </span>
                </button>
              ))}
            </div>
          )}

          <div className="sidebar-footer">
            <button className="btn btn-ghost" onClick={async () => {
              const p = await window.api.app.exportData()
              if (p) showToast(`已导出到 ${p}`)
            }}>
              导出数据
            </button>
          </div>
        </aside>

        <main className="content">
          {filteredBooks.length === 0 ? (
            <div className="empty">
              <div className="empty-icon">📚</div>
              <p className="empty-title">
                {data.books.length === 0 ? '书架还是空的' : '没有符合条件的书'}
              </p>
              <p className="empty-sub">
                {data.books.length === 0
                  ? '点击右上角「添加书籍」，选择你的 PDF 或 EPUB 文件'
                  : '试试调整筛选条件或清空搜索'}
              </p>
            </div>
          ) : (
            <div className="grid">
              {filteredBooks.map((book) => (
                <BookCard
                  key={book.id}
                  book={book}
                  tags={data.tags}
                  selected={book.id === selectedId}
                  onSelect={() => setSelectedId(book.id)}
                  onOpen={async (reader) => {
                    try {
                      await window.api.open.withReader(book.id, reader)
                      showToast(`已用 ${reader} 打开`)
                      await refresh()
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : '打开失败')
                    }
                  }}
                />
              ))}
            </div>
          )}
        </main>

        {selected && (
          <BookDetail
            book={selected}
            tags={data.tags}
            onClose={() => setSelectedId(null)}
            onUpdate={handleUpdate}
            onRemove={() => handleRemove(selected.id)}
            onCreateTag={handleTagCreate}
            onOpen={async (reader) => {
              try {
                await window.api.open.withReader(selected.id, reader)
                showToast(`已用 ${reader} 打开`)
                await refresh()
              } catch (err) {
                showToast(err instanceof Error ? err.message : '打开失败')
              }
            }}
          />
        )}
      </div>

      {showTagManager && (
        <TagManager
          tags={data.tags}
          onClose={() => setShowTagManager(false)}
          onCreate={handleTagCreate}
          onRename={async (id, name) => {
            await window.api.tags.rename(id, name)
            await refresh()
          }}
          onRemove={handleTagRemove}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
