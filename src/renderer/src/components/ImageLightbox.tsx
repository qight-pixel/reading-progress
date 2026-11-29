import { useEffect } from 'react'

interface Props {
  /** 要放大的图片（data URL） */
  src: string
  /** 关闭回调 */
  onClose: () => void
}

/**
 * 图片放大预览（全屏灯箱）。
 * 点背景或按 Esc 关闭。
 */
export function ImageLightbox({ src, onClose }: Props) {
  // 按 Esc 关闭
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="lightbox" onClick={onClose}>
      <button className="lightbox-close" onClick={onClose} title="关闭（Esc）">
        ✕
      </button>
      <img
        className="lightbox-img"
        src={src}
        alt="放大的图片"
        onClick={(e) => e.stopPropagation()}
      />
    </div>
  )
}
