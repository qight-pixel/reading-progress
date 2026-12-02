import { existsSync } from 'fs'
import { basename } from 'path'
import type { ParsedMeta } from '../../shared/types'
import { formatOf } from '../book'
import { parsePdf } from './pdf'
import { parseEpub } from './epub'
import { parseTxt } from './txt'
import { extractEpubCover, extractQuickLookCover } from './cover'

/**
 * 解析书籍元数据（标题/作者/章节/封面）。
 * 解析失败时逐级降级，保证添加流程永远能完成。
 */
export async function parseBook(filePath: string): Promise<ParsedMeta> {
  const format = formatOf(filePath)
  if (!format) {
    throw new Error('仅支持 PDF、EPUB 和 TXT 文件')
  }
  if (!existsSync(filePath)) {
    throw new Error(`文件不存在: ${filePath}`)
  }

  if (format === 'pdf') {
    try {
      const meta = await parsePdf(filePath)
      if (!meta.cover) {
        meta.cover = await extractQuickLookCover(filePath)
      }
      return meta
    } catch (err) {
      console.error('[parser] PDF 解析失败:', err)
      return {
        format: 'pdf',
        // 用 basename 而不是 split('/')：Windows 上路径分隔符是 \
        title: basename(filePath).replace(/\.pdf$/i, '') || '未命名',
        author: '',
        chapters: [],
        cover: await extractQuickLookCover(filePath)
      }
    }
  }

  if (format === 'txt') {
    // TXT 没有封面也没有目录，解析失败就退到最简信息
    try {
      return await parseTxt(filePath)
    } catch (err) {
      console.error('[parser] TXT 解析失败:', err)
      return {
        format: 'txt',
        title: basename(filePath).replace(/\.txt$/i, '') || '未命名',
        author: '',
        chapters: [],
        cover: undefined
      }
    }
  }

  try {
    const meta = await parseEpub(filePath)
    if (!meta.cover) {
      meta.cover = await extractEpubCover(filePath)
    }
    if (!meta.cover) {
      meta.cover = await extractQuickLookCover(filePath)
    }
    return meta
  } catch (err) {
    console.error('[parser] EPUB 解析失败:', err)
    return {
      format: 'epub',
      title: basename(filePath).replace(/\.epub$/i, '') || '未命名',
      author: '',
      chapters: [],
      cover: await extractQuickLookCover(filePath)
    }
  }
}
