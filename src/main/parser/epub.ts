import { readFile } from 'fs/promises'
import { basename } from 'path'
import { XMLParser } from 'fast-xml-parser'
import JSZip from 'jszip'
import type { Chapter, ParsedMeta } from '../../shared/types'

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  // 统一把可能重复的元素变成数组，避免单元素时结构不一致
  isArray: (name) => name === 'item' || name === 'itemref'
})

/**
 * fast-xml-parser 会把 XML 声明 `<?xml ?>` 保留成一个 `?xml` 节点，
 * 真正的根元素在它后面。这里取出根元素对象。
 */
function rootOf(parsed: any): Record<string, any> {
  if (!parsed || typeof parsed !== 'object') return {}
  const keys = Object.keys(parsed).filter((k) => k !== '?xml')
  if (keys.length === 0) return {}
  return parsed[keys[0]] ?? {}
}

/** 归一化 zip 内部路径（处理 . 和 ..） */
function normalizePath(path: string): string {
  const parts: string[] = []
  for (const seg of path.split('/')) {
    if (seg === '.' || seg === '') continue
    if (seg === '..') parts.pop()
    else parts.push(seg)
  }
  return parts.join('/')
}

/** 把相对路径拼到基础目录上 */
function joinPath(dir: string, rel: string): string {
  if (!rel) return dir
  if (rel.startsWith('/')) return normalizePath(rel)
  return normalizePath(dir ? `${dir}/${rel}` : rel)
}

function textOf(node: unknown): string {
  if (node == null) return ''
  if (typeof node === 'string') return node.trim()
  if (typeof node === 'number') return String(node)
  if (typeof node === 'object' && node !== null) {
    const obj = node as Record<string, unknown>
    if ('#text' in obj) return String(obj['#text']).trim()
  }
  return ''
}

/** 从 OPF 文档中提取 dc:title / dc:creator */
function parseOpfMetadata(opf: Record<string, any>): { title: string; author: string } {
  let title = ''
  let author = ''
  const metadata = opf?.metadata
  if (!metadata) return { title, author }

  const titles = Array.isArray(metadata['dc:title']) ? metadata['dc:title'] : [metadata['dc:title']]
  for (const t of titles) {
    const v = textOf(t)
    if (v) {
      title = v
      break
    }
  }

  const creators = Array.isArray(metadata['dc:creator'])
    ? metadata['dc:creator']
    : [metadata['dc:creator']]
  for (const c of creators) {
    const v = textOf(c)
    if (v) {
      author = v
      break
    }
  }

  return { title, author }
}

/** 解析 EPUB 的 NCX 目录（旧版 EPUB2） */
function parseNcx(ncx: unknown): Chapter[] {
  const root = rootOf(ncx)
  const navMap = root?.navMap
  if (!navMap) return []

  const navPoints = navMap.navPoint
  const list = Array.isArray(navPoints) ? navPoints : navPoints ? [navPoints] : []

  const chapters: Chapter[] = []
  for (const np of list) {
    const label = textOf(np?.navLabel?.text) || textOf(np?.navLabel)
    const src = np?.content?.['@_src']
    if (label || src) {
      chapters.push({ title: label || '未命名章节', href: src })
    }
  }
  return chapters
}

/** 解析 EPUB3 nav.xhtml 目录 */
function parseNavDoc(html: string): Chapter[] {
  const chapters: Chapter[] = []
  const re = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi
  let m: RegExpExecArray | null
  while ((m = re.exec(html)) !== null) {
    const href = m[1]
    const title = m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
    if (title) chapters.push({ title, href })
  }
  return chapters
}

/** 在 zip 中按候选路径查找文件（容忍路径写法差异） */
function findInZip(zip: JSZip, path: string): JSZip.JSZipObject | null {
  const direct = zip.file(path)
  if (direct) return direct
  const lower = path.toLowerCase()
  for (const name of Object.keys(zip.files)) {
    if (zip.files[name].dir) continue
    if (name.toLowerCase() === lower) return zip.file(name)
  }
  return null
}

/**
 * 解析 EPUB：container.xml -> OPF -> 元数据、spine 与目录
 */
export async function parseEpub(filePath: string): Promise<ParsedMeta> {
  const buf = await readFile(filePath)
  const zip = await JSZip.loadAsync(buf)

  // 1) 找到 OPF 路径
  let opfPath: string | undefined
  const containerFile = findInZip(zip, 'META-INF/container.xml')
  if (containerFile) {
    const containerRaw = await containerFile.async('string')
    const containerRoot = rootOf(parser.parse(containerRaw))
    const rootfiles = containerRoot?.rootfiles
    const rootfile = rootfiles?.rootfile
    const rootfileEl = Array.isArray(rootfile) ? rootfile[0] : rootfile
    opfPath = rootfileEl?.['@_full-path']
  }
  if (!opfPath) {
    opfPath = Object.keys(zip.files).find((n) => n.toLowerCase().endsWith('.opf'))
  }

  if (!opfPath) {
    return {
      format: 'epub',
      title: basename(filePath, '.epub'),
      author: '',
      chapters: []
    }
  }

  const opfFile = findInZip(zip, opfPath)
  if (!opfFile) {
    return {
      format: 'epub',
      title: basename(filePath, '.epub'),
      author: '',
      chapters: []
    }
  }

  const opfRaw = await opfFile.async('string')
  const opf = rootOf(parser.parse(opfRaw))

  const { title, author } = parseOpfMetadata(opf)

  // manifest 里所有 href 都相对于 OPF 所在目录
  const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : ''
  const fromOpf = (href: string): string => joinPath(opfDir, href.split('#')[0])

  // 2) manifest / spine
  const manifestItems: any[] = opf?.manifest?.item ?? []
  const manifestMap = new Map<string, any>()
  for (const item of manifestItems) {
    const id = item?.['@_id']
    if (id) manifestMap.set(id, item)
  }

  const spineItems: any[] = opf?.spine?.itemref ?? []

  const spineDocs: { href: string; index: number }[] = []
  spineItems.forEach((ref: any, index: number) => {
    const idref = ref?.['@_idref']
    const item = idref ? manifestMap.get(idref) : null
    const href = item?.['@_href']
    if (href) spineDocs.push({ href: fromOpf(href), index })
  })
  const hrefToIndex = new Map(spineDocs.map((d) => [d.href, d.index]))

  // 3) 目录：优先 NCX，其次 EPUB3 nav 文档
  let chapters: Chapter[] = []

  const ncxItem = manifestItems.find(
    (i: any) => String(i?.['@_media-type'] ?? '') === 'application/x-dtbncx+xml'
  )
  let ncxDir = opfDir
  if (ncxItem?.['@_href']) {
    const ncxPath = fromOpf(ncxItem['@_href'])
    ncxDir = ncxPath.includes('/') ? ncxPath.slice(0, ncxPath.lastIndexOf('/')) : ''
    const ncxFile = findInZip(zip, ncxPath)
    if (ncxFile) {
      const ncxRaw = await ncxFile.async('string')
      chapters = parseNcx(parser.parse(ncxRaw))
    }
  }

  if (chapters.length === 0) {
    const navItem = manifestItems.find((i: any) =>
      String(i?.['@_properties'] ?? '').includes('nav')
    )
    if (navItem?.['@_href']) {
      const navPath = fromOpf(navItem['@_href'])
      const navFile = findInZip(zip, navPath)
      if (navFile) {
        const navRaw = await navFile.async('string')
        chapters = parseNavDoc(navRaw)
      }
    }
  }

  // 4) 章节的 href 统一解析成 zip 内完整路径，并关联 spine 序号
  chapters = chapters.map((c) => {
    if (!c.href) return c
    // NCX 的 src 相对 NCX 自身目录，nav 文档的 href 相对 nav 文档目录
    const base = ncxItem?.['@_href'] ? ncxDir : opfDir
    const resolved = joinPath(base, c.href.split('#')[0])
    const idx = hrefToIndex.get(resolved)
    return { ...c, href: resolved, page: idx !== undefined ? idx : undefined }
  })

  // 5) 没有目录时，用 spine 文档名兜底
  if (chapters.length === 0) {
    chapters = spineDocs.map((d) => ({
      title: decodeURIComponent(d.href.replace(/\.[^.]+$/, '').split('/').pop() ?? '章节'),
      href: d.href,
      page: d.index
    }))
  }

  return {
    format: 'epub',
    title: title || basename(filePath, '.epub'),
    author,
    // EPUB 是流式排版，没有真实页码；
    // spineCount 只是章节数，不能当页数用（否则自动百分比会算错）。
    // 总页数留空由用户自填。
    totalPages: undefined,
    chapters
  }
}
