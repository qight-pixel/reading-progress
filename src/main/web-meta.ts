import { request } from 'http'
import { request as httpsRequest } from 'https'
import { URL } from 'url'

export interface WebMeta {
  title?: string
  author?: string
  cover?: string
}

/**
 * 抓网页的标题 / 作者 / 封面。
 *
 * 抓不到就返回空对象 —— 由调用方决定怎么提示用户，
 * 反正标题和封面都能手动改。
 */
export async function fetchWebMeta(url: string): Promise<WebMeta> {
  const html = await fetchHtml(url)
  if (!html) return {}

  const title = pickTitle(html)
  const meta = pickMeta(html)

  return {
    title: title || meta.title,
    author: meta.author,
    cover: meta.cover
  }
}

/** 抓 HTML 正文（只取前 512KB，避免大页面拖慢） */
function fetchHtml(url: string): Promise<string | null> {
  return new Promise((resolve) => {
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      resolve(null)
      return
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      resolve(null)
      return
    }

    const req = (parsed.protocol === 'https:' ? httpsRequest : request)(
      url,
      {
        method: 'GET',
        timeout: 15000,
        headers: {
          // 有些站点不给默认 UA 会返回 403
          'User-Agent':
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml'
        }
      },
      (res) => {
        // 跳转到最终地址（很多短链会 302）
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume()
          const next = new URL(res.headers.location, url).toString()
          fetchHtml(next).then(resolve)
          return
        }
        if (res.statusCode !== 200) {
          res.resume()
          resolve(null)
          return
        }

        let size = 0
        const chunks: Buffer[] = []
        res.on('data', (c: Buffer) => {
          size += c.length
          if (size <= 512 * 1024) chunks.push(c)
        })
        res.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')))
        res.on('error', () => resolve(null))
      }
    )
    req.on('timeout', () => {
      req.destroy()
      resolve(null)
    })
    req.on('error', () => resolve(null))
  })
}

/** <title> 标签 */
function pickTitle(html: string): string | undefined {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)
  if (!m) return undefined
  return decodeEntities(m[1]).trim() || undefined
}

/** og:title / og:image / author 这些 meta 标签 */
function pickMeta(html: string): { title?: string; author?: string; cover?: string } {
  const out: { title?: string; author?: string; cover?: string } = {}

  const grab = (names: string[]): string | undefined => {
    for (const name of names) {
      // 兼容 <meta property="og:title" content="..."> 和 content 在前的情况
      const re = new RegExp(
        `<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']*)["']`,
        'i'
      )
      const m = re.exec(html)
      if (m?.[1]) return decodeEntities(m[1]).trim()
    }
    return undefined
  }

  out.title = grab(['og:title', 'twitter:title'])
  out.author = grab(['author', 'og:article:author', 'twitter:creator'])
  out.cover = grab(['og:image', 'twitter:image'])
  return out
}

/** 解码 HTML 实体（只处理常见的几种） */
function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
}
