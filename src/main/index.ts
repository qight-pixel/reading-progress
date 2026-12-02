import { app, BrowserWindow, shell } from 'electron'
import { join } from 'path'
import { registerIpc } from './ipc'
import { NORMAL_WIDTH } from './window'
import { scheduleCoverRepair } from './cover-repair'
import { prepareCanvasNative } from './canvas-native'
import { logLine } from './logger'

let mainWindow: BrowserWindow | null = null

const isMac = process.platform === 'darwin'

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: NORMAL_WIDTH,
    height: 820,
    minWidth: 960,
    minHeight: 600,
    show: false,
    title: '学习/阅读进度追踪',
    // macOS：隐藏标题栏 + 红绿灯内嵌到内容里
    // Windows：隐藏标题栏，用系统原生的最小化/最大化/关闭按钮浮在右上角
    titleBarStyle: isMac ? 'hiddenInset' : 'hidden',
    ...(isMac
      ? {}
      : {
          titleBarOverlay: {
            color: '#1c1c1e',
            symbolColor: '#ffffff',
            height: 36
          }
        }),
    backgroundColor: '#1c1c1e',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })

  // 外部链接用系统浏览器打开
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  logLine(`--- 应用启动 ---`)
  logLine(`平台：${process.platform} ${process.arch}`)
  logLine(`版本：${app.getVersion()}`)
  logLine(`数据目录：${app.getPath('userData')}`)

  // 尽早把 @napi-rs/canvas 的原生模块路径定下来。
  // 打包后原生模块在 app.asar.unpacked 里，
  // 让 @napi-rs 自己去找经常找不着（"Cannot find native binding"），
  // PDF 封面就渲染不出来。详见 canvas-native.ts。
  prepareCanvasNative()

  registerIpc()
  createWindow()

  // 延后补全缺失的封面（不阻塞首屏）
  scheduleCoverRepair()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
