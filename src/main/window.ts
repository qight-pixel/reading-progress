import { BrowserWindow, screen } from 'electron'

/** 正常模式的窗口宽度 */
export const NORMAL_WIDTH = 1280
/** 窄栏（笔记）模式的窗口宽度：刚好放下详情栏 */
export const COMPACT_WIDTH = 400
/** 正常模式的最小宽度 */
const NORMAL_MIN_WIDTH = 960
/** 窄栏模式的最小宽度 */
const COMPACT_MIN_WIDTH = 320

let alwaysOnTop = false
let compact = false
/** 退出窄栏时恢复用的宽度 */
let restoreWidth = NORMAL_WIDTH

export interface WindowState {
  /** 是否置顶 */
  alwaysOnTop: boolean
  /** 是否窄栏（笔记）模式 */
  compact: boolean
}

export function getWindowState(): WindowState {
  return { alwaysOnTop, compact }
}

/**
 * 窗口置顶。
 * 置顶后切到别的应用阅读时，工具窗口仍然浮在上面，不会被盖住。
 */
export function setAlwaysOnTop(win: BrowserWindow | null, enabled: boolean): boolean {
  alwaysOnTop = enabled
  // 'floating'：浮在普通窗口之上
  win?.setAlwaysOnTop(enabled, 'floating')
  return alwaysOnTop
}

/**
 * 窄栏（笔记）模式。
 * 把窗口缩到只够显示详情栏的宽度，不挡阅读页面。
 */
export function setCompact(win: BrowserWindow | null, enabled: boolean): boolean {
  const wasCompact = compact
  compact = enabled
  if (!win) return compact

  const [width, height] = win.getSize()
  // 别把窗口撑出屏幕
  const maxWidth = screen.getPrimaryDisplay().workAreaSize.width

  if (enabled) {
    // 记住退出前的宽度
    if (!wasCompact) restoreWidth = width
    win.setMinimumSize(COMPACT_MIN_WIDTH, 420)
    win.setSize(Math.min(COMPACT_WIDTH, maxWidth), height)
  } else {
    win.setMinimumSize(NORMAL_MIN_WIDTH, 600)
    win.setSize(Math.min(restoreWidth || NORMAL_WIDTH, maxWidth), height)
  }
  return compact
}
