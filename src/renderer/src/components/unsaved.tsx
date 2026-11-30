import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'

/**
 * 一个未保存的改动。
 * - label：给用户看的名字，比如「笔记草稿」
 * - save：把这份改动存下来
 */
export interface UnsavedItem {
  label: string
  save: () => Promise<void>
}

/**
 * 收集各处未保存的改动。
 *
 * 详情面板里可能有多个来源会攒下未保存的东西：
 * 进度表单、笔记输入框、正在编辑的旧笔记。
 * 它们各自注册进来，关闭面板时统一问用户。
 */
interface UnsavedRegistry {
  /** 登记一份未保存的改动，返回一个注销函数 */
  register: (item: UnsavedItem) => () => void
  /** 当前所有未保存的改动 */
  items: UnsavedItem[]
  /** 有没有未保存的东西 */
  hasAny: () => boolean
  /** 把所有未保存的都存下来 */
  saveAll: () => Promise<void>
  /** 丢弃所有未保存的（调各自的撤销） */
  discardAll: () => void
}

const RegistryContext = createContext<UnsavedRegistry | null>(null)

export function UnsavedProvider({ children }: { children: React.ReactNode }) {
  // 用 ref 存「当前有哪些」，避免每次变化都重建函数
  const itemsRef = useRef<Map<string, UnsavedItem>>(new Map())
  const seq = useRef(0)
  const [version, setVersion] = useState(0)

  const register = useCallback((item: UnsavedItem) => {
    const id = `unsaved-${seq.current++}`
    itemsRef.current.set(id, item)
    setVersion((v) => v + 1)
    return () => {
      itemsRef.current.delete(id)
      setVersion((v) => v + 1)
    }
  }, [])

  const value = useMemo<UnsavedRegistry>(
    () => ({
      register,
      items: Array.from(itemsRef.current.values()),
      hasAny: () => itemsRef.current.size > 0,
      saveAll: async () => {
        // 复制一份再逐个存，避免保存过程中又注册了新的
        const list = Array.from(itemsRef.current.values())
        for (const item of list) {
          await item.save()
        }
      },
      discardAll: () => {
        itemsRef.current.clear()
        setVersion((v) => v + 1)
      }
    }),
    [register, version]
  )

  return <RegistryContext.Provider value={value}>{children}</RegistryContext.Provider>
}

export function useUnsaved(): UnsavedRegistry {
  const ctx = useContext(RegistryContext)
  if (!ctx) throw new Error('useUnsaved 必须在 UnsavedProvider 里用')
  return ctx
}
