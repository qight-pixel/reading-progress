import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'fs'
import { join } from 'path'
import { app } from 'electron'

/**
 * 把日志写到文件里。
 *
 * 为什么需要：
 * 打包成 .exe 之后没有控制台窗口，console.log 打不出来。
 * 出问题时用户只能截图，但截图看不到报错详情。
 * 写进数据目录的话，用户把那个文件发过来就行。
 *
 * 日志文件：<userData>/logs/app.log
 */

const MAX_LOG_SIZE = 2 * 1024 * 1024 // 2MB 以后重新开始写

function logDir(): string {
  return join(app.getPath('userData'), 'logs')
}

function logFile(): string {
  return join(logDir(), 'app.log')
}

/** 写一行日志（带时间戳） */
export function logLine(message: string): void {
  try {
    const dir = logDir()
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true })

    const file = logFile()
    // 太大了就清空重来，别让日志无限膨胀
    if (existsSync(file)) {
      try {
        if (statSync(file).size > MAX_LOG_SIZE) {
          writeFileSync(file, '')
        }
      } catch {
        // 忽略
      }
    }

    const ts = new Date().toLocaleString('zh-CN', { hour12: false })
    appendFileSync(file, `[${ts}] ${message}\n`, 'utf-8')
  } catch {
    // 日志写不进去也不能影响主流程
  }
}

/** 读出日志内容 */
export function readLog(): string {
  try {
    const file = logFile()
    if (!existsSync(file)) return ''
    return readFileSync(file, 'utf-8')
  } catch {
    return ''
  }
}
