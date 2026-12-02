import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AppData, Book, ReadingStatus } from '../../shared/types'
import { READING_STATUSES, STATUS_COLORS, STATUS_LABELS } from '../../shared/types'
import { resolvePercent } from '../../shared/progress'
import { orderedTags } from '../../shared/tags'
import { friendlyError } from './ipc-error'
import { BookCard } from './components/BookCard'
import { BookDetail } from './components/BookDetail'
import { AddDialog } from './components/AddDialog'
import { TagManager } from './components/TagManager'
import { TagList } from './components/TagList'
import { NotesSummary } from './components/NotesSummary'
import { UnsavedDialog } from './components/UnsavedDialog'
import { useUnsaved } from './components/unsaved'

type SortKey = 'recent' | 'added' | 'title' | 'progress'

export default function App() {
  const [data, setData] = useState<AppData>({
    version: 4,
    books: [],
    tags: [],
    tagOrder: [],
    notesBookOrder: []
  })
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<ReadingStatus | 'all'>('all')
  const [activeTagIds, setActiveTagIds] = useState<string[]>([])
  const [sortKey, setSortKey] = useState<SortKey>('recent')
  const [showTagManager, setShowTagManager] = useState(false)
  // 添加条目的弹窗
  const [showAddDialog, setShowAddDialog] = useState(false)
  // 「+ 添加项目」按钮，弹窗要挂在它下面
  const addBtnRef = useRef<HTMLButtonElement>(null)
  // 全屏笔记汇总页打开时显示哪本书
  const [notesBookId, setNotesBookId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  // 关详情面板时，如果有未保存的内容，先弹确认框
  const [pendingClose, setPendingClose] = useState(false)
  // 窗口置顶：切到别的应用阅读时，工具浮在上面
  const [alwaysOnTop, setAlwaysOnTop] = useState(false)
  // 窄栏（笔记）模式：窗口缩到只显示详情栏，不挡阅读页面
  const [compact, setCompact] = useState(false)
  const unsaved = useUnsaved()

  const refresh = useCallback(async () => {
    const next = await window.api.books.list()
    setData(next)
    return next
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  /**
   * 读一下窗口状态。
   * 正常情况下都是默认（不置顶、正常宽度），但主进程可能已经切过了，
   * 这里同步一下，免得界面和实际窗口对不上。
   */
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const s = await window.api.window.getState()
        if (!cancelled) {
          setAlwaysOnTop(s.alwaysOnTop)
          setCompact(s.compact)
        }
      } catch {
        // 老版本没有这个接口，忽略
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast(null), 2600)
  }, [])

  /**
   * 启动时检查主进程版本。
   * 渲染层是打包进 app 的，正常情况下两边永远一致；
   * 万一不一致（比如开发时只刷新了页面），提示用户重启，
   * 而不是等到点按钮才报一句看不懂的 "No handler registered"。
   */
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const v = await window.api.app.version()
        if (!cancelled && !v) {
          showToast('应用版本异常，请完全退出后重新打开')
        }
      } catch {
        // 老版本没有这个接口，忽略
      }
    })()
    return () => {
      cancelled = true
    }
  }, [showToast])

  /** 切换置顶 */
  const toggleAlwaysOnTop = useCallback(async () => {
    try {
      const next = await window.api.window.setAlwaysOnTop(!alwaysOnTop)
      setAlwaysOnTop(next)
      showToast(next ? '已置顶，切到别的应用阅读时也不会被盖住' : '已取消置顶')
    } catch (err) {
      showToast(friendlyError(err))
    }
  }, [alwaysOnTop, showToast])

  /**
   * 切换窄栏（笔记）模式。
   * 窄栏时只留详情栏，笔记输入框固定在底部，方便边读边记。
   */
  const toggleCompact = useCallback(async () => {
    try {
      const next = await window.api.window.setCompact(!compact)
      setCompact(next)
      if (next && !selectedId) {
        // 窄栏只有详情栏，先随便打开一本书
        const first = data.books[0]
        if (first) setSelectedId(first.id)
      }
      showToast(next ? '已切到笔记模式，窗口缩到详情栏宽度' : '已恢复正常宽度')
    } catch (err) {
      showToast(friendlyError(err))
    }
  }, [compact, selectedId, data.books, showToast])

  const handleAdd = useCallback(async () => {
    setShowAddDialog(true)
  }, [])

  /** 添加电子书：选文件 */
  const handleAddFile = useCallback(
    async (filePath: string) => {
      if (!filePath) return
      setBusy(true)
      try {
        const book = await window.api.books.add(filePath)
        await refresh()
        setSelectedId(book.id)
        setShowAddDialog(false)
        showToast(`已添加《${book.meta.title}》`)
      } catch (err) {
        showToast(friendlyError(err))
        throw err
      } finally {
        setBusy(false)
      }
    },
    [refresh, showToast]
  )

  /** 添加纸质书 */
  const handleAddPaper = useCallback(
    async (title: string, author: string) => {
      try {
        const book = await window.api.books.addPaper(title, author)
        await refresh()
        setSelectedId(book.id)
        setShowAddDialog(false)
        showToast(`已添加《${book.meta.title}》`)
      } catch (err) {
        showToast(friendlyError(err))
        throw err
      }
    },
    [refresh, showToast]
  )

  /** 添加网课 */
  const handleAddWeb = useCallback(
    async (url: string, title: string, coverUrl?: string) => {
      try {
        const book = await window.api.books.addWeb(url, title)
        // 封面是可选的，失败不影响添加
        if (coverUrl) {
          try {
            await window.api.books.setWebCover(book.id, coverUrl)
          } catch {
            // 封面下载失败就算了
          }
        }
        await refresh()
        setSelectedId(book.id)
        setShowAddDialog(false)
        showToast(`已添加《${book.meta.title}》`)
      } catch (err) {
        showToast(friendlyError(err))
        throw err
      }
    },
    [refresh, showToast]
  )

  /** 网课：用浏览器打开网址 */
  const handleOpenUrl = useCallback(
    async (id: string) => {
      try {
        await window.api.books.openUrl(id)
      } catch (err) {
        showToast(err instanceof Error ? err.message : '打开失败')
      }
    },
    [showToast]
  )

  /**
   * 用系统默认程序打开电子书文件。
   * 和在访达 / 资源管理器里双击文件的行为一致。
   */
  const handleOpen = useCallback(
    async (id: string) => {
      try {
        await window.api.open.withSystem(id)
        await refresh()
      } catch (err) {
        showToast(err instanceof Error ? err.message : '打开失败')
      }
    },
    [refresh, showToast]
  )

  const handleRemove = useCallback(
    async (id: string) => {
      await window.api.books.remove(id)
      if (selectedId === id) setSelectedId(null)
      await refresh()
      showToast('已从内容库移除')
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

  /**
   * 关闭详情面板。
   * 如果有未保存的内容，先问用户 —— 用户可以直接在弹窗里选保存。
   */
  const requestCloseDetail = useCallback(() => {
    if (unsaved.hasAny()) {
      setPendingClose(true)
      return
    }
    setSelectedId(null)
  }, [unsaved])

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
      showToast('标签已删除')
    },
    [refresh, showToast]
  )

  /** 拖拽排序后保存标签顺序 */
  const handleTagReorder = useCallback(
    async (orderedIds: string[]) => {
      // 先本地更新，避免等 IPC 回来时顺序会闪一下
      setData((prev) => ({ ...prev, tagOrder: orderedIds }))
      await window.api.tags.reorder(orderedIds)
      await refresh()
    },
    [refresh]
  )

  /** 按拖拽后的顺序排列的标签 */
  const sortedTags = useMemo(() => orderedTags(data), [data])

  /** 每个标签被多少本书使用 */
  const tagUsage = useMemo(() => {
    const map: Record<string, number> = {}
    for (const b of data.books) {
      for (const tid of b.tagIds) {
        map[tid] = (map[tid] ?? 0) + 1
      }
    }
    return map
  }, [data.books])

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
          return resolvePercent(b.progress, b.meta.totalPages) - resolvePercent(a.progress, a.meta.totalPages)
      }
    })

    return list
  }, [data.books, query, statusFilter, activeTagIds, sortKey])

  const selected = data.books.find((b) => b.id === selectedId) ?? null
  const notesBook = data.books.find((b) => b.id === notesBookId) ?? null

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
          <h1 className="app-title">
            {compact ? '笔记' : '学习/阅读进度追踪'}
          </h1>
          <div className="toolbar">
            {compact ? null : (
              <>
                <input
                  className="search-input"
                  placeholder="搜索标题或作者…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <select
                  className="select"
                  value={sortKey}
                  onChange={(e) => setSortKey(e.target.value as SortKey)}
                >
                  <option value="recent">最近活动</option>
                  <option value="added">添加时间</option>
                  <option value="title">标题</option>
                  <option value="progress">当前进度</option>
                </select>
              </>
            )}
            <button
              className={`btn btn-sm ${alwaysOnTop ? 'toggle-on' : ''}`}
              onClick={() => void toggleAlwaysOnTop()}
              title="置顶：切到别的应用阅读时，工具浮在上面"
            >
              {alwaysOnTop ? '📌 已置顶' : '📌 置顶'}
            </button>
            <button
              className={`btn btn-sm ${compact ? 'toggle-on' : ''}`}
              onClick={() => void toggleCompact()}
              title="笔记模式：窗口缩到详情栏宽度，不挡阅读页面"
            >
              📖 笔记模式
            </button>
            <button
              className="btn btn-primary"
              ref={addBtnRef}
              onClick={handleAdd}
              disabled={busy}
            >
              {busy ? '解析中…' : '+ 添加项目'}
            </button>
          </div>
        </div>
      </header>

      <div className={`body ${compact ? 'compact' : ''}`}>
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

          <TagList
            tags={sortedTags}
            usage={tagUsage}
            activeTagIds={activeTagIds}
            onToggle={(id) =>
              setActiveTagIds((prev) =>
                prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
              )
            }
            onRemove={handleTagRemove}
            onReorder={handleTagReorder}
            onManage={() => setShowTagManager(true)}
          />

          <div className="sidebar-footer">
            <button className="btn btn-ghost" onClick={async () => {
              const p = await window.api.app.exportData()
              if (p) showToast(`已导出到 ${p}`)
            }}>
              导出数据
            </button>
            <button
              className="btn btn-ghost btn-sm"
              title="打包后没有控制台，出问题时看这里"
              onClick={async () => {
                try {
                  await window.api.log.openFolder()
                } catch (err) {
                  showToast(friendlyError(err))
                }
              }}
            >
              日志
            </button>
          </div>
        </aside>

        <main className="content">
          {compact ? null : filteredBooks.length === 0 ? (
            <div className="empty">
              <div className="empty-icon">📚</div>
              <p className="empty-title">
                {data.books.length === 0 ? '内容库还是空的' : '没有符合条件的内容'}
              </p>
              <p className="empty-sub">
                {data.books.length === 0
                  ? '点击右上角「添加项目」，可以添加电子书、纸质书或网址'
                  : '试试调整筛选条件或清空搜索'}
              </p>
            </div>
          ) : (
            <div className="grid">
              {filteredBooks.map((book) => (
                <BookCard
                  key={book.id}
                  book={book}
                  tags={sortedTags}
                  selected={book.id === selectedId}
                  onSelect={() => {
                    // 换书等于退出当前详情，未保存的内容也要问一下
                    if (unsaved.hasAny()) {
                      setPendingClose(true)
                      return
                    }
                    setSelectedId(book.id)
                  }}
                  onRemove={() => handleRemove(book.id)}
                  onOpenUrl={() => void handleOpenUrl(book.id)}
                  onOpen={() => void handleOpen(book.id)}
                />
              ))}
            </div>
          )}
        </main>

        {selected && (
          <BookDetail
            // 换书时整个面板重新挂载，
            // 否则上一本的表单状态会漏到下一本
            key={selected.id}
            book={selected}
            tags={data.tags}
            onClose={requestCloseDetail}
            onUpdate={handleUpdate}
            onRemove={() => handleRemove(selected.id)}
            onCreateTag={handleTagCreate}
            onError={showToast}
            onOpenNotes={() => setNotesBookId(selected.id)}
            compact={compact}
            onOpenUrl={() => void handleOpenUrl(selected.id)}
            onOpen={() => void handleOpen(selected.id)}
          />
        )}
      </div>

      {notesBook && (
        <NotesSummary
          book={notesBook}
          books={data.books}
          bookOrder={data.notesBookOrder}
          onReorderBooks={async (orderedIds) => {
            await window.api.notes.reorderBooks(orderedIds)
            await refresh()
          }}
          onUpdate={handleUpdate}
          onError={showToast}
          onClose={() => setNotesBookId(null)}
          onSwitchBook={(id) => setNotesBookId(id)}
        />
      )}

      {showAddDialog && (
        <AddDialog
          anchorRef={addBtnRef}
          onClose={() => setShowAddDialog(false)}
          onAddFile={handleAddFile}
          onAddPaper={handleAddPaper}
          onAddWeb={handleAddWeb}
          onError={showToast}
        />
      )}

      {showTagManager && (
        <TagManager
          tags={sortedTags}
          usage={tagUsage}
          onClose={() => setShowTagManager(false)}
          onCreate={handleTagCreate}
          onRename={async (id, name) => {
            await window.api.tags.rename(id, name)
            await refresh()
          }}
          onRemove={handleTagRemove}
        />
      )}

      {pendingClose && (
        <UnsavedDialog
          onCancel={() => setPendingClose(false)}
          onDiscard={() => {
            unsaved.discardAll()
            setPendingClose(false)
            setSelectedId(null)
          }}
          onSave={async () => {
            await unsaved.saveAll()
            unsaved.discardAll()
            setPendingClose(false)
            setSelectedId(null)
          }}
          onError={showToast}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}
