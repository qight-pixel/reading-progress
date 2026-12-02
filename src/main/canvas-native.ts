import { existsSync } from 'fs'
import { join } from 'path'
import { app } from 'electron'
import { createRequire } from 'module'
import { logLine } from './logger'

/**
 * @napi-rs/canvas 的原生模块加载。
 *
 * 踩过的坑（Windows 上 PDF 封面提不出来）：
 * @napi-rs/canvas 靠 package.json 里的 optionalDependencies
 * 找到对应平台的 .node 文件，代码写死了：
 *
 *   require('./skia.win32-x64-msvc.node')          // 相对路径，as 内没有
 *   require('@napi-rs/canvas-win32-x64-msvc')       // 靠 Node 的模块解析
 *
 * 打包后这两个都靠不住：
 *   - .node 在 app.asar.unpacked 里，require 相对路径找不到
 *   - 在 asar 里解析包名路径，Electron 的 asar 补丁不一定能正确重定向到
 *     .unpacked 那一份
 * 结果就抛 "Cannot find native binding"，
 * PDF 渲染整个挂掉（EPUB 不需要 canvas，所以 EPUB 是好的）。
 *
 * 解法：自己算出 .node 文件的绝对路径，
 * 用 NAPI_RS_NATIVE_LIBRARY_PATH 这个环境变量告诉 @napi-rs/canvas
 * 「原生模块就在这儿，直接 require 它」。
 * 这个变量是 @napi-rs 官方留的后门，优先级最高，
 * 不用再走那套容易出错的模块解析。
 */

/** 当前平台对应的 .node 文件名 */
function nativeFileName(): string {
  const platform = process.platform
  const arch = process.arch

  if (platform === 'win32') {
    if (arch === 'x64') return 'skia.win32-x64-msvc.node'
    if (arch === 'arm64') return 'skia.win32-arm64-msvc.node'
    if (arch === 'ia32') return 'skia.win32-ia32-msvc.node'
  } else if (platform === 'darwin') {
    if (arch === 'x64') return 'skia.darwin-x64.node'
    if (arch === 'arm64') return 'skia.darwin-arm64.node'
    return 'skia.darwin-universal.node'
  } else if (platform === 'linux') {
    if (arch === 'x64') return 'skia.linux-x64-gnu.node'
    if (arch === 'arm64') return 'skia.linux-arm64-gnu.node'
  }
  return ''
}

/**
 * 找出 @napi-rs/canvas 原生模块的绝对路径。
 *
 * 找几个地方：
 * 1) resources/node_modules/@napi-rs/canvas-<平台>/  （我们打包时单独拷的）
 * 2) app.asar.unpacked/node_modules/@napi-rs/canvas/node_modules/@napi-rs/canvas-<平台>/
 * 3) app.asar 内解包出来的路径
 * 4) 开发时的 node_modules
 */
function findNativeBinding(): string | undefined {
  const fileName = nativeFileName()
  if (!fileName) return undefined

  const candidates: string[] = []

  // 1) 打包时用 extraResources 单独拷出来的那份（最可靠）
  if (process.resourcesPath) {
    candidates.push(
      join(process.resourcesPath, 'node_modules', '@napi-rs', `canvas-${platformArch()}`, fileName)
    )
  }

  // 2) asar.unpacked 里的
  if (process.resourcesPath) {
    candidates.push(
      join(
        process.resourcesPath,
        'app.asar.unpacked',
        'node_modules',
        '@napi-rs',
        'canvas',
        'node_modules',
        '@napi-rs',
        `canvas-${platformArch()}`,
        fileName
      )
    )
  }

  // 3) 就在 @napi-rs/canvas 旁边的（少数情况会这样）
  candidates.push(join(canvasDir(), fileName))

  // 4) 开发时的 node_modules
  try {
    const require = createRequire(import.meta.url)
    const pkgDir = join(require.resolve('@napi-rs/canvas/package.json'), '..')
    candidates.push(join(pkgDir, fileName))
    candidates.push(
      join(pkgDir, 'node_modules', '@napi-rs', `canvas-${platformArch()}`, fileName)
    )
  } catch {
    // 没装（打包后正常情况），忽略
  }

  for (const p of candidates) {
    if (p && existsSync(p)) return p
  }
  return undefined
}

/** npm 上的平台包名后缀，比如 canvas-win32-x64-msvc */
function platformArch(): string {
  const platform = process.platform
  const arch = process.arch
  if (platform === 'win32') {
    if (arch === 'x64') return 'win32-x64-msvc'
    if (arch === 'arm64') return 'win32-arm64-msvc'
    if (arch === 'ia32') return 'win32-ia32-msvc'
  } else if (platform === 'darwin') {
    if (arch === 'x64') return 'darwin-x64'
    if (arch === 'arm64') return 'darwin-arm64'
    return 'darwin-universal'
  } else if (platform === 'linux') {
    return `${arch}-linux-gnu`
  }
  return `${platform}-${arch}`
}

/** @napi-rs/canvas 包所在目录 */
function canvasDir(): string {
  try {
    const require = createRequire(import.meta.url)
    return join(require.resolve('@napi-rs/canvas/package.json'), '..')
  } catch {
    return ''
  }
}

let prepared = false

/**
 * 在 import @napi-rs/canvas 之前调用。
 * 把原生模块的绝对路径写进 NAPI_RS_NATIVE_LIBRARY_PATH，
 * 让 @napi-rs 直接 require 那个文件，绕开 asar 里的模块解析。
 */
export function prepareCanvasNative(): void {
  if (prepared) return
  prepared = true

  try {
    const p = findNativeBinding()
    if (p) {
      process.env.NAPI_RS_NATIVE_LIBRARY_PATH = p
      logLine(`[cover] @napi-rs/canvas 原生模块：${p}`)
    } else {
      logLine(`[cover] 找不到 @napi-rs/canvas 原生模块（${nativeFileName() || '未知平台'}）`)
    }
  } catch (err) {
    logLine(
      `[cover] 准备 @napi-rs/canvas 原生模块出错：${err instanceof Error ? err.message : String(err)}`
    )
  }
}

/**
 * 加载 @napi-rs/canvas，失败时把真实原因记下来。
 *
 * @napi-rs 抛的 "Cannot find native binding" 是个笼统的错，
 * 真正的失败原因藏在 error.cause 里（是一条链）。
 * 不把链记下来，日志里只有一句没用的报错。
 */
export async function loadCanvas(): Promise<any> {
  prepareCanvasNative()

  try {
    return await import('@napi-rs/canvas')
  } catch (err) {
    const detail = describeError(err)
    logLine(`[cover] @napi-rs/canvas 加载失败：${detail}`)
    throw err
  }
}

/** 把错误连同 cause 链一起展开成人能读的文字 */
function describeError(err: unknown): string {
  const parts: string[] = []
  let cur: any = err
  let depth = 0
  while (cur && depth < 8) {
    const msg = cur instanceof Error ? cur.message : String(cur)
    parts.push(msg)
    cur = cur?.cause
    depth++
  }
  return parts.join(' ← ')
}

/** 供 app 启动时调用（app.getPath 需要 ready 之后） */
export function initCanvasNative(): void {
  if (app?.isReady?.()) prepareCanvasNative()
}
