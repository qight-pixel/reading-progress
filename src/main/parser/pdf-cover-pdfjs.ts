import { existsSync, mkdirSync, rmSync } from 'fs'
import { readFile } from 'fs/promises'
import { createRequire } from 'module'
import { dirname, join } from 'path'
import { app } from 'electron'
import { logLine } from '../logger'

/**
 * PDF 封面渲染（跨平台，不依赖 Swift）。
 *
 * 用 pdfjs-dist 把第一页画到 canvas 上。
 * @napi-rs/canvas 是 pdfjs 的可选依赖，有 macOS / Windows / Linux 的预编译包，
 * 不需要编译工具链。
 *
 * 文字用 pdfjs 自带的字体渲染，中文也能正常显示
 * （和原来 macOS 原生 PDFKit 的效果接近）。
 */

/** 渲染失败时的提示，方便排查 */
let lastError: string | null = null

export function lastRenderError(): string | null {
  return lastError
}

/**
 * 找到 pdfjs-dist 的资源目录（标准字体、cmaps）。
 *
 * 打包后 pdfjs 的代码被 bundler 打进 out/main/chunks，
 * 但 standard_fonts / cmaps 是数据文件，不会被打进去，
 * 所以 electron-builder 会把它们放到 resources/pdfjs/ 下。
 *
 * 返回的是普通路径而不是 file:// URL：
 * pdfjs 在 Node 下用 fs.readFile 读，直接给路径最稳
 * （Windows 上 file:///C:/... 这种字符串 fs 不认）。
 */
export function pdfjsResourceDirs(): { fonts: string; cmaps: string } {
  const candidates: string[] = []

  // 打包后：resources/pdfjs/standard_fonts
  if (process.resourcesPath) {
    candidates.push(join(process.resourcesPath, 'pdfjs'))
  }

  // 开发时：node_modules/pdfjs-dist
  try {
    const require = createRequire(import.meta.url)
    candidates.push(dirname(require.resolve('pdfjs-dist/package.json')))
  } catch {
    // 没装（打包后正常情况），忽略
  }

  // 兜底：应用目录下的 node_modules。
  // app.getAppPath() 只有在 Electron 里才有，脚本里跑会抛错，
  // 所以这里要兜住。
  try {
    candidates.push(join(app.getAppPath(), 'node_modules', 'pdfjs-dist'))
  } catch {
    // 不在 Electron 里，跳过
  }
  candidates.push(join(process.cwd(), 'node_modules', 'pdfjs-dist'))

  for (const root of candidates) {
    const fonts = join(root, 'standard_fonts')
    const cmaps = join(root, 'cmaps')
    if (existsSync(fonts)) {
      return { fonts, cmaps }
    }
  }

  // 一个都找不到就让 pdfjs 报错，调用方会降级
  const fallback = candidates[0] ?? join(process.cwd(), 'node_modules', 'pdfjs-dist')
  return { fonts: join(fallback, 'standard_fonts'), cmaps: join(fallback, 'cmaps') }
}

/** 已经加载好的 @napi-rs/canvas 模块（供 CanvasFactory 用） */
let canvasModule: any = null

/**
 * 自定义 CanvasFactory。
 *
 * 为什么必须自己实现：
 * pdfjs 4.x 内置的 NodeCanvasFactory 里写死了
 *
 *   createRequire(pathToFileURL(__filename).href)("@napi-rs/canvas")
 *
 * 打包后 esbuild 会把 import.meta.url 换成 __filename，
 * 于是它从 out/main/chunks/ 那个位置去解析 @napi-rs/canvas。
 * 但打包后这个包在 app.asar.unpacked 里，asar 内路径解析原生模块会失败，
 * pdfjs 就静默退化成「没有 canvas」——渲染出一张近乎空白的图
 * （实测 647 字节），界面上看着像「封面坏了」。
 *
 * 自己实现的话，canvas 从我们自己 import 的地方拿，
 * 不依赖 pdfjs 从哪个路径解析。
 *
 * 注意 pdfjs 是 `new CanvasFactory({...})` 这样用的，
 * 所以这里要传一个类（构造函数），不是实例。
 */
class NapiCanvasFactory {
  /** enableHWA 开关，pdfjs 4.x 的构造函数要 */
  #enableHWA = false

  constructor(options: { enableHWA?: boolean } = {}) {
    this.#enableHWA = options.enableHWA ?? false
  }

  create(width: number, height: number) {
    if (width <= 0 || height <= 0) {
      throw new Error('Invalid canvas size')
    }
    if (!canvasModule) {
      throw new Error('@napi-rs/canvas 还没加载')
    }
    const canvas = canvasModule.createCanvas(width, height)
    return {
      canvas,
      context: canvas.getContext('2d', {
        willReadFrequently: !this.#enableHWA
      })
    }
  }

  reset(
    canvasAndContext: { canvas: any; context: any },
    width: number,
    height: number
  ): void {
    if (!canvasAndContext.canvas) {
      throw new Error('Canvas is not specified')
    }
    canvasAndContext.canvas.width = width
    canvasAndContext.canvas.height = height
  }

  destroy(canvasAndContext: { canvas: any; context: any }): void {
    if (!canvasAndContext.canvas) return
    canvasAndContext.canvas.width = 0
    canvasAndContext.canvas.height = 0
    canvasAndContext.canvas = null
    canvasAndContext.context = null
  }
}

/**
 * 把 @napi-rs/canvas 的关键类挂到 globalThis。
 *
 * pdfjs 在 Node 下会检查 globalThis.DOMMatrix / ImageData / Path2D，
 * 没有的话会打印 "rendering may be broken" 然后渲染出错。
 * 自己 import 之后直接挂上去，pdfjs 就有了。
 */
async function polyfillCanvasGlobals(): Promise<any> {
  try {
    const canvas = await import('@napi-rs/canvas')
    const g = globalThis as any
    if (!g.DOMMatrix && canvas.DOMMatrix) g.DOMMatrix = canvas.DOMMatrix
    if (!g.ImageData && canvas.ImageData) g.ImageData = canvas.ImageData
    if (!g.Path2D && canvas.Path2D) g.Path2D = canvas.Path2D
    return canvas
  } catch (err) {
    logLine(
      `[cover] @napi-rs/canvas 加载失败：${err instanceof Error ? err.message : String(err)}`
    )
    throw err
  }
}

/**
 * 渲染 PDF 第一页为 PNG data URL。
 * 失败返回 undefined，调用方可以降级到其它方式。
 */
export async function renderPdfCoverWithPdfjs(
  filePath: string,
  maxSize = 600
): Promise<string | undefined> {
  lastError = null
  try {
    canvasModule = await polyfillCanvasGlobals()
    const createCanvas = canvasModule.createCanvas

    const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf.mjs')

    const data = new Uint8Array(await readFile(filePath))
    const dirs = pdfjsResourceDirs()

    const doc = await pdfjs.getDocument({
      data,
      // 关键：自己提供 CanvasFactory，绕开 pdfjs 内置的那个
      // （它从打包后的 chunk 路径解析 @napi-rs/canvas，会失败）
      CanvasFactory: NapiCanvasFactory,
      // 关键：worker 关掉，全部在主线程跑。
      //
      // 踩过的坑（Windows 上封面全是空白/纯色方块）：
      // pdfjs 默认开 worker。而 canvas 对象没法结构化克隆传输，
      // 连续两次 getDocument 时第二次会抛
      // "Cannot transfer object of unsupported type."
      //
      // 实际场景正好会连续调用两次：
      //   parsePdf() 先 getDocument 读元数据和书签，
      //   紧接着 renderPdfCover() 又 getDocument 渲染封面。
      // 第二次就挂了，pdfjs 静默退化，画出一张纯白小图（实测 647 字节）。
      //
      // worker: null 让整个流程都在主线程，不会再有传输问题。
      // 代价是渲染大 PDF 会阻塞一下主进程，但对封面来说可以接受。
      worker: null,
      // 注意：disableFontFace 一定要保持 false（Node 下默认也是 false）。
      // 打开它的话 pdfjs 会走 FontFace API 路径，
      // 而 @napi-rs/canvas 没有 FontFace，文字会全部渲染不出来
      // （只有色块和图片能显示）。
      disableFontFace: false,
      isEvalSupported: false,
      useSystemFonts: false,
      // 不指定这两个的话，PDF 里的标准字体（Helvetica 等）
      // 会渲染成空白
      standardFontDataUrl: dirs.fonts + '/',
      cMapUrl: dirs.cmaps + '/',
      cMapPacked: true
    }).promise

    try {
      const page = await doc.getPage(1)
      const base = page.getViewport({ scale: 1 })
      // 等比缩放到 maxSize
      const scale = Math.min(maxSize / base.width, maxSize / base.height)
      const viewport = page.getViewport({ scale })

      const canvas = createCanvas(
        Math.max(1, Math.ceil(viewport.width)),
        Math.max(1, Math.ceil(viewport.height))
      )
      const ctx = canvas.getContext('2d')
      // 铺个白底，不然透明区域在深色界面上很难看
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)

      await page.render({
        canvasContext: ctx as any,
        viewport,
        canvas: canvas as any
      }).promise

      const png = canvas.toBuffer('image/png')

      // 渲染出来是空白的话（只有白底），说明有问题，
      // 别把这种垃圾当成封面存下去。
      if (await isBlankCanvas(png)) {
        lastError = '渲染结果是空白页'
        logLine(`[cover] ${filePath} 渲染出来是空白页，不作为封面`)
        return undefined
      }

      return `data:image/png;base64,${png.toString('base64')}`
    } finally {
      await doc.destroy()
    }
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err)
    console.error('[cover] pdfjs 渲染 PDF 首页失败:', err)
    logLine(`[cover] pdfjs 渲染失败 ${filePath}: ${lastError}`)
    return undefined
  }
}

/**
 * 判断渲染结果是不是一张几乎空白的图。
 *
 * 踩过的坑：canvas 加载失败时 pdfjs 不报错，
 * 只是渲染出一张纯白/纯色的小图（几百字节）。
 * 这种图存下来会显示成灰色方块，比没有封面还难看。
 */
export async function isBlankCanvas(png: Buffer): Promise<boolean> {
  // 正常的封面肯定不止这么小（PNG 光是文件头就有 ~100 字节，
  // 有内容的封面至少几十 KB）
  if (png.length > 4096) return false

  try {
    const { createCanvas, loadImage } = await import('@napi-rs/canvas')
    const img = await loadImage(png)
    const canvas = createCanvas(img.width, img.height)
    const ctx = canvas.getContext('2d')
    ctx.drawImage(img, 0, 0)
    const { data } = ctx.getImageData(0, 0, img.width, img.height)

    // 数一下有多少像素不是纯白
    let notWhite = 0
    const total = data.length / 4
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] < 245 || data[i + 1] < 245 || data[i + 2] < 245) {
        notWhite++
      }
    }
    // 超过 0.5% 的像素不是白色，就认为有内容
    return notWhite / total < 0.005
  } catch (err) {
    // 判断不了就按大小保守处理
    logLine(`[cover] 判断封面是否空白失败：${err instanceof Error ? err.message : String(err)}`)
    return png.length < 1024
  }
}

/** 是否有可用的 canvas 实现（没有的话渲染必然失败） */
export async function hasCanvas(): Promise<boolean> {
  try {
    await import('@napi-rs/canvas')
    return true
  } catch {
    return false
  }
}

/** 临时目录（渲染中间产物用） */
export function tempDir(prefix: string): string {
  return join(app.getPath('temp'), prefix)
}

/** 确保目录存在 */
export function ensureDir(dir: string): void {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true })
}

/** 删目录（忽略失败） */
export function rmDir(dir: string): void {
  try {
    rmSync(dir, { recursive: true, force: true })
  } catch {
    // 忽略失败
  }
}
