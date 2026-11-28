import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { join } from 'path'
import type { AppData } from '../shared/types'

const DATA_VERSION = 1

function emptyData(): AppData {
  return { version: DATA_VERSION, books: [], tags: [] }
}

/** 数据目录：~/Library/Application Support/reading-progress */
function dataDir(): string {
  return join(app.getPath('userData'), 'data')
}

function dataFile(): string {
  return join(dataDir(), 'library.json')
}

let cache: AppData | null = null

function load(): AppData {
  if (cache) return cache
  try {
    const file = dataFile()
    if (existsSync(file)) {
      const raw = readFileSync(file, 'utf-8')
      const parsed = JSON.parse(raw) as AppData
      cache = { ...emptyData(), ...parsed }
      return cache
    }
  } catch (err) {
    console.error('[store] 读取数据失败，使用空数据:', err)
  }
  cache = emptyData()
  return cache
}

/** 原子写入：先写临时文件再 rename，避免写入中断损坏数据 */
function persist(): void {
  if (!cache) return
  const dir = dataDir()
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
  const target = dataFile()
  const tmp = `${target}.tmp`
  writeFileSync(tmp, JSON.stringify(cache, null, 2), 'utf-8')
  renameSync(tmp, target)
}

export const store = {
  get(): AppData {
    return load()
  },

  mutate<T>(fn: (data: AppData) => T): T {
    const data = load()
    const result = fn(data)
    persist()
    return result
  },

  /** 强制从磁盘重新读取（用于导入外部数据后刷新） */
  reload(): AppData {
    cache = null
    return load()
  }
}
