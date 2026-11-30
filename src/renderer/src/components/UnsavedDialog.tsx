import { useState } from 'react'
import { useUnsaved } from './unsaved'

interface Props {
  /** 确认保存（并关闭） */
  onSave: () => Promise<void>
  /** 放弃改动（并关闭） */
  onDiscard: () => void
  /** 继续编辑（不关闭） */
  onCancel: () => void
  onError: (msg: string) => void
}

/**
 * 关闭详情面板前的确认弹窗。
 * 列出还没保存的东西，让用户选保存 / 放弃 / 继续编辑。
 */
export function UnsavedDialog({ onSave, onDiscard, onCancel, onError }: Props) {
  const { items } = useUnsaved()
  const [saving, setSaving] = useState(false)

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal unsaved-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>还有没保存的内容</h2>
        </div>

        <div className="modal-body">
          <p className="unsaved-intro">下面这些还没保存：</p>
          <ul className="unsaved-list">
            {items.map((it, i) => (
              <li key={i}>{it.label}</li>
            ))}
          </ul>
          <p className="unsaved-question">要现在保存吗？</p>
        </div>

        <div className="modal-footer">
          <button className="btn btn-ghost" onClick={onCancel} disabled={saving}>
            继续编辑
          </button>
          <button className="btn btn-ghost" onClick={onDiscard} disabled={saving}>
            放弃改动
          </button>
          <button
            className="btn btn-primary"
            onClick={async () => {
              setSaving(true)
              try {
                await onSave()
              } catch (err) {
                onError(err instanceof Error ? err.message : '保存失败')
                setSaving(false)
              }
            }}
            disabled={saving}
          >
            {saving ? '保存中…' : '保存并关闭'}
          </button>
        </div>
      </div>
    </div>
  )
}
