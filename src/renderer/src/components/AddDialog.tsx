import { useEffect, useState } from 'react'
import type { BookKind } from '../../../shared/types'
import { KIND_LABELS } from '../../../shared/types'

interface Props {
  onClose: () => void
  onAddFile: (filePath: string) => Promise<void>
  onAddPaper: (title: string, author: string) => Promise<void>
  onAddWeb: (url: string, title: string, coverUrl?: string) => Promise<void>
  onError: (msg: string) => void
}

type Tab = BookKind

/**
 * 添加条目的弹窗。
 * 三种类型：电子书（选文件）、纸质书（手填）、网课（贴网址）。
 */
export function AddDialog({ onClose, onAddFile, onAddPaper, onAddWeb, onError }: Props) {
  const [tab, setTab] = useState<Tab>('ebook')

  // 电子书
  const [busy, setBusy] = useState(false)

  // 纸质书
  const [paperTitle, setPaperTitle] = useState('')
  const [paperAuthor, setPaperAuthor] = useState('')

  // 网课
  const [url, setUrl] = useState('')
  const [webTitle, setWebTitle] = useState('')
  const [fetching, setFetching] = useState(false)
  const [coverUrl, setCoverUrl] = useState<string | undefined>()
  // 切换标签页时重置网课那边抓到的信息
  useEffect(() => {
    if (tab !== 'web') {
      setCoverUrl(undefined)
    }
  }, [tab])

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
      const msg = err instanceof Error ? err.message : '抓取失败'
      onError(`${msg}，已用网址当标题，可以手动改`)
      setWebTitle(trimmed)
    } finally {
      setFetching(false)
    }
  }

  const handleSubmit = async () => {
    setBusy(true)
    try {
      if (tab === 'ebook') {
        await onAddFile('')
      } else if (tab === 'paper') {
        if (!paperTitle.trim()) {
          onError('书名不能为空')
          return
        }
        await onAddPaper(paperTitle.trim(), paperAuthor.trim())
      } else {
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
      onError(err instanceof Error ? err.message : '添加失败')
    } finally {
      setBusy(false)
    }
  }

  const handlePickFile = async () => {
    const filePath = await window.api.meta.pickFile()
    if (!filePath) return
    setBusy(true)
    try {
      await onAddFile(filePath)
    } catch (err) {
      onError(err instanceof Error ? err.message : '添加失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal add-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <span className="modal-title">添加条目</span>
          <button className="btn btn-ghost btn-icon" onClick={onClose} title="关闭">
            ✕
          </button>
        </div>

        <div className="add-tabs">
          {(['ebook', 'paper', 'web'] as Tab[]).map((k) => (
            <button
              key={k}
              className={`add-tab ${tab === k ? 'active' : ''}`}
              onClick={() => setTab(k)}
            >
              {KIND_LABELS[k]}
            </button>
          ))}
        </div>

        <div className="modal-body">
          {tab === 'ebook' && (
            <div className="field">
              <label className="field-label">选择文件</label>
              <div className="field-hint">支持 PDF 和 EPUB，不会拷贝文件，只记录路径</div>
              <button className="btn btn-primary" onClick={handlePickFile} disabled={busy}>
                {busy ? '解析中…' : '选择文件…'}
              </button>
            </div>
          )}

          {tab === 'paper' && (
            <>
              <div className="field">
                <label className="field-label">书名</label>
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

          {tab === 'web' && (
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
                  placeholder="网课 / 视频的标题"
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

        {tab !== 'ebook' && (
          <div className="modal-footer">
            <button className="btn btn-ghost" onClick={onClose}>
              取消
            </button>
            <button className="btn btn-primary" onClick={handleSubmit} disabled={busy}>
              {busy ? '添加中…' : '添加'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
