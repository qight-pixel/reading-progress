import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { BookKind } from '../../../shared/types'
import { KIND_LABELS } from '../../../shared/types'
import { friendlyError } from '../ipc-error'

interface Props {
  /** 弹窗要挂在哪个按钮下面 */
  anchorRef: React.RefObject<HTMLButtonElement | null>
  onClose: () => void
  onAddFile: (filePath: string) => Promise<void>
  onAddPaper: (title: string, author: string) => Promise<void>
  onAddWeb: (url: string, title: string, coverUrl?: string) => Promise<void>
  onError: (msg: string) => void
}

/** 电子书支持的格式 */
const ACCEPTED_EXT = ['pdf', 'epub']
/** 单个文件大小上限（MB） */
const MAX_SIZE_MB = 200
/** 弹窗宽度，和 CSS 里的 .add-popover 对应 */
const POPOVER_WIDTH = 460

/** 校验一个电子书文件 */
function checkFile(file: File): string | null {
  const name = file.name.toLowerCase()
  const ok = ACCEPTED_EXT.some((ext) => name.endsWith(`.${ext}`))
  if (!ok) return `「${file.name}」不是支持的格式（只支持 PDF 和 EPUB）`
  if (file.size > MAX_SIZE_MB * 1024 * 1024) {
    return `「${file.name}」超过 ${MAX_SIZE_MB}MB`
  }
  return null
}

/**
 * 添加条目的弹窗。
 * 挂在「+ 添加项目」按钮下面，顶部先选类型，选了才显示对应表单。
 */
export function AddDialog({
  anchorRef,
  onClose,
  onAddFile,
  onAddPaper,
  onAddWeb,
  onError
}: Props) {
  const [kind, setKind] = useState<BookKind | null>(null)
  const [busy, setBusy] = useState(false)

  // 纸质书
  const [paperTitle, setPaperTitle] = useState('')
  const [paperAuthor, setPaperAuthor] = useState('')

  // 网课 / 网址
  const [url, setUrl] = useState('')
  const [webTitle, setWebTitle] = useState('')
  const [fetching, setFetching] = useState(false)
  const [coverUrl, setCoverUrl] = useState<string | undefined>()

  // 电子书拖拽上传
  const [dragging, setDragging] = useState(false)
  const [droppedFile, setDroppedFile] = useState<string | null>(null)
  const dragDepth = useRef(0)

  const popoverRef = useRef<HTMLDivElement>(null)

  /**
   * 定位弹窗：贴在按钮下面，右边缘跟按钮对齐。
   * 靠下就往上翻，避免顶出窗口。
   */
  useLayoutEffect(() => {
    const anchor = anchorRef.current
    const pop = popoverRef.current
    if (!anchor || !pop) return

    const a = anchor.getBoundingClientRect()
    const h = pop.offsetHeight

    let top = a.bottom + 6
    if (h + top > window.innerHeight - 8) {
      // 下面放不下，就挂到按钮上面
      top = Math.max(8, a.top - h - 6)
    }

    let left = a.right - POPOVER_WIDTH
    // 别顶出左边
    if (left < 8) left = 8

    pop.style.top = `${top}px`
    pop.style.left = `${left}px`
  }, [anchorRef, kind, dragging])

  // 点外面关闭
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (popoverRef.current?.contains(t)) return
      if (anchorRef.current?.contains(t)) return
      onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [anchorRef, onClose])

  /** 处理拖进来的电子书文件 */
  const handleFiles = useCallback(
    async (files: File[]) => {
      const file = files[0]
      if (!file) return
      const err = checkFile(file)
      if (err) {
        onError(err)
        return
      }
      // 拖进来的文件拿不到真实路径（浏览器安全限制），
      // 得让用户再点一次按钮确认位置
      setDroppedFile(file.name)
    },
    [onError]
  )

  /** 用系统对话框选电子书 */
  const handlePickFile = async () => {
    const filePath = await window.api.meta.pickFile()
    if (!filePath) return
    setBusy(true)
    try {
      await onAddFile(filePath)
    } catch (err) {
      onError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  /** 抓网页标题 */
  const handleFetch = async () => {
    const trimmed = url.trim()
    if (!trimmed) {
      onError('请先输入网址')
      return
    }
    setFetching(true)
    try {
      const meta = await window.api.books.fetchWebMeta(trimmed)
      if (meta.title) {
        setWebTitle(meta.title)
      } else {
        // 抓不到标题：报错 + 用网址当标题，之后能手动改
        onError('没能抓到网页标题，已用网址当标题，可以手动改')
        setWebTitle(trimmed)
      }
      setCoverUrl(meta.cover)
    } catch (err) {
      const msg = friendlyError(err)
      onError(`${msg}，已用网址当标题，可以手动改`)
      setWebTitle(trimmed)
    } finally {
      setFetching(false)
    }
  }

  const handleSubmit = async () => {
    setBusy(true)
    try {
      if (kind === 'paper') {
        if (!paperTitle.trim()) {
          onError('标题不能为空')
          return
        }
        await onAddPaper(paperTitle.trim(), paperAuthor.trim())
      } else if (kind === 'web') {
        const trimmedUrl = url.trim()
        if (!trimmedUrl) {
          onError('网址不能为空')
          return
        }
        if (!webTitle.trim()) {
          onError('标题不能为空')
          return
        }
        await onAddWeb(trimmedUrl, webTitle.trim(), coverUrl)
      }
    } catch (err) {
      onError(friendlyError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {/* 透明遮罩：点空白处关闭弹窗，不挡住滚动 */}
      <div className="popover-backdrop" onClick={onClose} />

      <div className="add-popover" ref={popoverRef}>
        <div className="add-popover-head">
          <span className="add-popover-title">添加项目</span>
          <button className="btn btn-ghost btn-icon" onClick={onClose} title="关闭">
            ✕
          </button>
        </div>

        {/* 先选类型 */}
        <div className="add-tabs">
          {(['ebook', 'paper', 'web'] as BookKind[]).map((k) => (
            <button
              key={k}
              className={`add-tab ${kind === k ? 'active' : ''}`}
              onClick={() => setKind(k)}
            >
              {KIND_LABELS[k]}
            </button>
          ))}
        </div>

        <div className="add-popover-body">
          {/* ---- 电子书：支持拖拽上传 ---- */}
          {kind === 'ebook' && (
            <div className="field">
              <label className="field-label">选择文件</label>

              <div
                className={`drop-zone ${dragging ? 'dragging' : ''}`}
                onDragEnter={(e) => {
                  e.preventDefault()
                  dragDepth.current += 1
                  setDragging(true)
                }}
                onDragOver={(e) => {
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'copy'
                }}
                onDragLeave={(e) => {
                  e.preventDefault()
                  dragDepth.current -= 1
                  if (dragDepth.current <= 0) {
                    dragDepth.current = 0
                    setDragging(false)
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  dragDepth.current = 0
                  setDragging(false)
                  void handleFiles([...e.dataTransfer.files])
                }}
              >
                <div className="drop-zone-icon">📄</div>
                <div className="drop-zone-text">
                  {droppedFile ? (
                    <>
                      已选中 <strong>{droppedFile}</strong>
                      <br />
                      <span className="field-hint-inline">点下面的按钮确认文件位置</span>
                    </>
                  ) : dragging ? (
                    '松手就放到这里'
                  ) : (
                    '把文件拖到这里'
                  )}
                </div>
                <div className="drop-zone-rules">
                  支持 PDF、EPUB
                  <br />
                  单文件 &lt; {MAX_SIZE_MB}MB，一次一个
                </div>
              </div>

              <button className="btn btn-primary" onClick={handlePickFile} disabled={busy}>
                {busy ? '解析中…' : '选择文件…'}
              </button>
              <div className="field-hint">不会拷贝文件，只记录路径</div>
            </div>
          )}

          {/* ---- 纸质书 ---- */}
          {kind === 'paper' && (
            <>
              <div className="field">
                <label className="field-label">标题</label>
                <input
                  className="input"
                  value={paperTitle}
                  onChange={(e) => setPaperTitle(e.target.value)}
                  placeholder="例如：设计中的设计"
                />
              </div>
              <div className="field">
                <label className="field-label">作者（可留空）</label>
                <input
                  className="input"
                  value={paperAuthor}
                  onChange={(e) => setPaperAuthor(e.target.value)}
                  placeholder="作者"
                />
              </div>
              <div className="field-hint">纸质书没有文件，进度按页码记录</div>
            </>
          )}

          {/* ---- 网课 / 网址 ---- */}
          {kind === 'web' && (
            <>
              <div className="field">
                <label className="field-label">网址</label>
                <div className="url-row">
                  <input
                    className="input"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://..."
                  />
                  <button className="btn btn-sm" onClick={handleFetch} disabled={fetching}>
                    {fetching ? '抓取中…' : '抓标题'}
                  </button>
                </div>
              </div>
              <div className="field">
                <label className="field-label">标题</label>
                <input
                  className="input"
                  value={webTitle}
                  onChange={(e) => setWebTitle(e.target.value)}
                  placeholder="课程 / 视频的标题"
                />
                <div className="field-hint">抓不到标题时会自动用网址填上，之后可以手动改</div>
              </div>
              {coverUrl && (
                <div className="field">
                  <label className="field-label">封面</label>
                  <div className="web-cover-preview">
                    <img src={coverUrl} alt="封面预览" />
                    <span className="field-hint-inline">添加后会自动下载保存</span>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {kind && kind !== 'ebook' && (
          <div className="add-popover-foot">
            <button className="btn btn-ghost" onClick={onClose}>
              取消
            </button>
            <button className="btn btn-primary" onClick={handleSubmit} disabled={busy}>
              {busy ? '添加中…' : '添加'}
            </button>
          </div>
        )}
      </div>
    </>
  )
}
