import { readFile } from 'fs/promises'
import { basename } from 'path'
import JSZip from 'jszip'
import { XMLParser } from 'fast-xml-parser'
import type { ParsedMeta } from '../../shared/types'
import { logLine } from '../logger'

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
    for (const item of manifestItems) {
      const props = String(item?.['@_properties'] ?? '')
      if (props.includes('cover-image') && item?.['@_href']) {
        coverHref = fromOpf(item['@_href'])
        break
      }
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
        const found = manifestItems.find((i: any) => i?.['@_id'] === contentId)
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

    if (!coverHref) return undefined

    const coverFile = zip.file(coverHref)
    if (!coverFile) return undefined

    const ext = coverHref.split('.').pop()?.toLowerCase() ?? 'jpg'
    const mime =
      ext === 'png' ? 'image/png' : ext === 'gif' ? 'image/gif' : ext === 'webp' ? 'image/webp' : 'image/jpeg'
    const content = await coverFile.async('nodebuffer')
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
