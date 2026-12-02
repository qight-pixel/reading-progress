import { readFile } from 'fs/promises'
import { basename } from 'path'
import JSZip from 'jszip'
import { XMLParser } from 'fast-xml-parser'
import type { ParsedMeta } from '../../shared/types'
import { logLine } from '../logger'
import { looksLikeImage } from '../image-detect'

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  isArray: (name) => name === 'item' || name === 'itemref'
})

/** 取出 XML 根元素对象（跳过 `<?xml ?>` 声明节点） */
function rootOf(parsed: any): Record<string, any> {
  if (!parsed || typeof parsed !== 'object') return {}
  const keys = Object.keys(parsed).filter((k) => k !== '?xml')
  if (keys.length === 0) return {}
  return parsed[keys[0]] ?? {}
}

/**
 * 提取 EPUB 内嵌封面：优先 manifest 里标记为 cover-image 的 item，
 * 其次 OPF metadata 里的 <meta name="cover" content="...">，
 * 最后兜底找图片文件名含 cover 的资源。
 */
export async function extractEpubCover(filePath: string): Promise<string | undefined> {
  try {
    const buf = await readFile(filePath)
    const zip = await JSZip.loadAsync(buf)

    // 找到 OPF
    const containerFile = zip.file('META-INF/container.xml')
    let opfPath: string | undefined
    if (containerFile) {
      const containerRaw = await containerFile.async('string')
      const containerRoot = rootOf(parser.parse(containerRaw))
      const rootfiles = containerRoot?.rootfiles
      const rootfile = rootfiles?.rootfile
      const el = Array.isArray(rootfile) ? rootfile[0] : rootfile
      opfPath = el?.['@_full-path']
    }
    if (!opfPath) {
      const names = Object.keys(zip.files).filter((n) => n.toLowerCase().endsWith('.opf'))
      opfPath = names[0]
    }
    if (!opfPath) return undefined

    const opfFile = zip.file(opfPath)
    if (!opfFile) return undefined
    const opfRaw = await opfFile.async('string')
    const opf = rootOf(parser.parse(opfRaw))

    const manifestItems = opf?.manifest?.item ?? []
    let coverHref: string | undefined

    // manifest 里的 href 相对于 OPF 所在目录
    const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : ''
    const fromOpf = (href: string): string => {
      const clean = href.split('#')[0]
      const full = opfDir ? `${opfDir}/${clean}` : clean
      const parts: string[] = []
      for (const seg of full.split('/')) {
        if (seg === '.' || seg === '') continue
        if (seg === '..') parts.pop()
        else parts.push(seg)
      }
      return parts.join('/')
    }

    // 1) properties 含 cover-image
    //
    // 踩过的坑：一个 EPUB 里可能有好几个 item 都标了 cover-image，
    // 其中一个是 XHTML 页面（text/cover.xhtml），一个是真正的图片。
    // 之前不挑类型直接取第一个，结果把 HTML 当图片存成了封面，
    // 显示成灰色方块，还报 "Unsupported image type"。
    // 所以这里只认真正的图片资源。
    const isImageItem = (item: any): boolean => {
      const href = String(item?.['@_href'] ?? '').toLowerCase()
      if (!href) return false
      if (!/\.(jpg|jpeg|png|gif|webp|bmp|tiff?)$/.test(href)) return false
      // media-type 说了算（更准），没有就退回扩展名
      const type = String(item?.['@_media-type'] ?? '').toLowerCase()
      if (type && !type.startsWith('image/')) return false
      return true
    }

    const coverImageItems = manifestItems.filter(
      (item: any) =>
        String(item?.['@_properties'] ?? '').includes('cover-image') && isImageItem(item)
    )
    if (coverImageItems.length > 0) {
      coverHref = fromOpf(coverImageItems[0]['@_href'])
    }

    // 2) <meta name="cover" content="id"/>
    if (!coverHref) {
      const metas = opf?.metadata?.meta
      const list = Array.isArray(metas) ? metas : metas ? [metas] : []
      const coverMeta = list.find(
        (m: any) => String(m?.['@_name'] ?? '').toLowerCase() === 'cover'
      )
      const contentId = coverMeta?.['@_content']
      if (contentId) {
        const found = manifestItems.find(
          (i: any) => i?.['@_id'] === contentId && isImageItem(i)
        )
        if (found?.['@_href']) coverHref = fromOpf(found['@_href'])
      }
    }

    // 3) 兜底：文件名含 cover 的图片
    if (!coverHref) {
      const candidates = Object.keys(zip.files).filter((n) => {
        const lower = n.toLowerCase()
        return (
          !zip.files[n].dir &&
          /\.(jpg|jpeg|png|gif|webp)$/.test(lower) &&
          lower.includes('cover')
        )
      })
      if (candidates.length > 0) coverHref = candidates[0]
    }

    // 4) 兜底：只有 XHTML 页面被标成 cover-image，
    //    那就去找那个页面里引用的第一张图。
    if (!coverHref) {
      const coverPageItems = manifestItems.filter(
        (item: any) =>
          String(item?.['@_properties'] ?? '').includes('cover-image') &&
          /\.(xhtml|html|htm)$/i.test(String(item?.['@_href'] ?? ''))
      )
      for (const item of coverPageItems) {
        const pageHref = fromOpf(item['@_href'])
        const pageFile = zip.file(pageHref)
        if (!pageFile) continue
        let html = ''
        try {
          html = await pageFile.async('string')
        } catch {
          continue
        }
        // 找页面里 <img src="..."> 引用的图片
        const imgMatch = /<img[^>]+src\s*=\s*["']([^"']+)["']/i.exec(html)
        if (!imgMatch) continue
        const imgHref = fromOpf(imgMatch[1])
        if (zip.file(imgHref)) {
          coverHref = imgHref
          break
        }
      }
    }

    if (!coverHref) return undefined

    const coverFile = zip.file(coverHref)
    if (!coverFile) return undefined

    const ext = coverHref.split('.').pop()?.toLowerCase() ?? 'jpg'
    const mime =
      ext === 'png' ? 'image/png' : ext === 'gif' ? 'image/gif' : ext === 'webp' ? 'image/webp' : 'image/jpeg'
    const content = await coverFile.async('nodebuffer')

    // 校验一下真的是图片（靠魔数，不靠扩展名）。
    // 扩展名骗人的情况真的存在（把 HTML 存成 .jpg），
    // 存进去的话界面上就是一个坏掉的灰方块。
    if (!looksLikeImage(content)) {
      logLine(`[cover] EPUB 封面候选 ${coverHref} 不是图片，已跳过`)
      return undefined
    }

    return `data:${mime};base64,${content.toString('base64')}`
  } catch (err) {
    console.error('[cover] EPUB 封面提取失败:', err)
    logLine(`[cover] EPUB 封面提取失败 ${filePath}: ${err instanceof Error ? err.message : String(err)}`)
    return undefined
  }
}

/**
 * 用 macOS qlmanage 为任意文件生成缩略图（PDF / EPUB 通用兜底）。
 *
 * 只有 macOS 有 qlmanage，其它平台直接返回 undefined，
 * 由调用方走各自的降级路径（pdfjs 渲染 / EPUB 内嵌封面）。
 */
export async function extractQuickLookCover(filePath: string): Promise<string | undefined> {
  if (process.platform !== 'darwin') return undefined
  const { execFile } = await import('child_process')
  const { mkdtempSync, readFileSync, existsSync, readdirSync, rmSync } = await import('fs')
  const { tmpdir } = await import('os')
  const { join } = await import('path')

  const dir = mkdtempSync(join(tmpdir(), 'rp-cover-'))
  try {
    await new Promise<void>((resolve) => {
      const child = execFile(
        '/usr/bin/qlmanage',
        ['-t', '-s', '400', '-o', dir, filePath],
        { timeout: 15000 },
        () => resolve()
      )
      child.on('error', () => resolve())
    })

    const files = readdirSync(dir).filter((f) => f.endsWith('.png'))
    if (files.length === 0) return undefined
    const pngPath = join(dir, files[0])
    if (!existsSync(pngPath)) return undefined
    const buf = readFileSync(pngPath)
    return `data:image/png;base64,${buf.toString('base64')}`
  } catch {
    return undefined
  } finally {
    try {
      rmSync(dir, { recursive: true, force: true })
    } catch {
      // 忽略清理失败
    }
  }
}

/** 从文件名推测标题（解析失败时的兜底） */
export function titleFromPath(filePath: string): string {
  return basename(filePath).replace(/\.(pdf|epub)$/i, '')
}

export type { ParsedMeta }
