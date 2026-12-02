import { useEffect, useState } from 'react'

/**
 * 宿主平台。
 *
 * 用来适配少量跟系统相关的文案，比如「在访达中显示」在 Windows 上
 * 应该说「在资源管理器中显示」。
 *
 * 只在极少数地方用得到，别为了这个把整个应用平台化了。
 */
export function usePlatform(): string {
  const [platform, setPlatform] = useState('')
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const p = await window.api.app.platform()
        if (!cancelled) setPlatform(p)
      } catch {
        // 老版本没有这个接口，按 macOS 处理
        if (!cancelled) setPlatform('darwin')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])
  return platform
}

/** 是不是 macOS */
export function useIsMac(): boolean {
  const platform = usePlatform()
  // 平台还没读到时先按 macOS 处理，反正只有这一处文案受影响
  return platform === '' || platform === 'darwin'
}
