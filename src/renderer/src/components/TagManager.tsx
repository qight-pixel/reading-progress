import { useState } from 'react'
import type { Tag } from '../../../shared/types'

interface Props {
  tags: Tag[]
  /** 每个标签被多少本书使用，用于删除前提示 */
  usage: Record<string, number>
  onClose: () => void
  onCreate: (name: string, color?: string) => Promise<Tag>
  onRename: (id: string, name: string) => Promise<void>
  onRemove: (id: string) => Promise<void>
}

const PALETTE = ['#0a84ff', '#30d158', '#ff9f0a', '#ff453a', '#bf5af2', '#64d2ff', '#ff375f', '#8e8e93']

export function TagManager({ tags, usage, onClose, onCreate, onRename, onRemove }: Props) {
  const [name, setName] = useState('')
  const [color, setColor] = useState(PALETTE[0])
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  const [confirmId, setConfirmId] = useState<string | null>(null)

  const create = async () => {
    const n = name.trim()
    if (!n) return
    await onCreate(n, color)
    setName('')
  }

  const remove = async (id: string) => {
    await onRemove(id)
    setConfirmId(null)
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>标签管理</h2>
          <button className="btn btn-ghost btn-icon" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="modal-body">
          <div className="tag-create-row">
            <input
              className="input"
              placeholder="标签名称"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void create()
              }}
            />
            <div className="color-picker">
              {PALETTE.map((c) => (
                <button
                  key={c}
                  className={`color-dot ${color === c ? 'active' : ''}`}
                  style={{ background: c }}
                  onClick={() => setColor(c)}
                  aria-label={c}
                />
              ))}
            </div>
            <button className="btn btn-primary" onClick={create} disabled={!name.trim()}>
              创建
            </button>
          </div>

          <div className="tag-manage-list">
            {tags.length === 0 && <div className="field-empty">还没有标签</div>}
            {tags.map((t) => (
              <div key={t.id} className="tag-manage-item">
                {confirmId === t.id ? (
                  <div className="tag-confirm">
                    <span className="tag-confirm-text">
                      删除「{t.name}」？
                      {usage[t.id] > 0 && ` 会从 ${usage[t.id]} 本书上移除`}
                    </span>
                    <button className="btn btn-sm btn-danger" onClick={() => remove(t.id)}>
                      确认删除
                    </button>
                    <button className="btn btn-sm btn-ghost" onClick={() => setConfirmId(null)}>
                      取消
                    </button>
                  </div>
                ) : (
                  <>
                    <span className="dot" style={{ background: t.color }} />
                    {editingId === t.id ? (
                      <>
                        <input
                          className="input input-inline"
                          value={editingName}
                          autoFocus
                          onChange={(e) => setEditingName(e.target.value)}
                          onKeyDown={async (e) => {
                            if (e.key === 'Enter') {
                              await onRename(t.id, editingName)
                              setEditingId(null)
                            }
                            if (e.key === 'Escape') setEditingId(null)
                          }}
                        />
                        <button
                          className="btn btn-sm btn-primary"
                          onClick={async () => {
                            await onRename(t.id, editingName)
                            setEditingId(null)
                          }}
                        >
                          保存
                        </button>
                      </>
                    ) : (
                      <>
                        <span className="tag-manage-name">
                          {t.name}
                          {usage[t.id] > 0 && <span className="tag-usage">{usage[t.id]} 本</span>}
                        </span>
                        <button
                          className="btn btn-sm btn-ghost"
                          onClick={() => {
                            setEditingId(t.id)
                            setEditingName(t.name)
                          }}
                        >
                          重命名
                        </button>
                        <button
                          className="btn btn-sm btn-ghost danger"
                          onClick={() => setConfirmId(t.id)}
                        >
                          删除
                        </button>
                      </>
                    )}
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
