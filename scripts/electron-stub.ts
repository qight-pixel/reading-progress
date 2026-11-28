/** 测试用的 electron 桩：只需要 app.getPath */
import { tmpdir } from 'os'
import { join } from 'path'

// 每次运行用独立目录，避免多次测试之间互相污染
const testDir = join(tmpdir(), `rp-e2e-stub-${process.pid}`)

export const app = {
  getPath: (name: string) => {
    if (name === 'userData') return join(testDir, 'userData')
    return testDir
  },
  getAppPath: () => testDir,
  on: () => {},
  whenReady: () => Promise.resolve()
}

export const ipcMain = { handle: () => {} }
export const dialog = {}
export const shell = {}
export const BrowserWindow = class {}
export const contextBridge = {}
export const ipcRenderer = {}
