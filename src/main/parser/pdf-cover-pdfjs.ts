import { existsSync, mkdirSync, rmSync } from 'fs'
import { readFile } from 'fs/promises'
import { createRequire } from 'module'
import { dirname, join } from 'path'
import { app } from 'electron'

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
    const pdfjs: any = await import('pdfjs-dist/legacy/build/pdf.mjs')
    const { createCanvas } = await import('@napi-rs/canvas')

    const data = new Uint8Array(await readFile(filePath))
    const dirs = pdfjsResourceDirs()

    const doc = await pdfjs.getDocument({
      data,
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
      return `data:image/png;base64,${png.toString('base64')}`
    } finally {
      await doc.destroy()
    }
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err)
    console.error('[cover] pdfjs 渲染 PDF 首页失败:', err)
    return undefined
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
    // 忽略清理失败
  }
}
