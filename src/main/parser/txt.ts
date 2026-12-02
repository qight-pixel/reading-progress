import { readFile } from 'fs/promises'
import { basename } from 'path'
import type { ParsedMeta } from '../../shared/types'

/**
 * 解析 TXT 文件。
 *
 * TXT 没有内置的元数据和目录，所以只做最小的事：
 *  - 标题取文件名
 *  - 不做章节（用户可以在界面上自填）
 *  - 封面没有（显示占位符）
 *
 * 顺带做一件事：判断文件是不是纯文本。
 * 万一用户拖进来一个二进制文件 disguised 成 .txt，
 * 早点报错比后面出怪问题好。
 */

/** 超过这个大小就不看了，只是想判断是不是文本 */
const SNIFF_SIZE = 64 * 1024

/**
 * 判断一段字节是不是像纯文本。
 *
 * 判据：没有 NUL 字节，且大部分字节是可打印字符或常见空白。
 */
export function looksLikeText(buf: Buffer): boolean {
  if (buf.length === 0) return true

  let suspicious = 0
  const sample = buf.subarray(0, Math.min(buf.length, SNIFF_SIZE))

  for (const byte of sample) {
    // NUL 字节基本可以确定是二进制
    if (byte === 0) return false
    // 控制字符（除了 \t \n \r）算可疑
    if (byte < 32 && byte !== 9 && byte !== 10 && byte !== 13) {
      suspicious++
    }
  }

  // 超过 5% 的可疑字节就当二进制
  return suspicious / sample.length < 0.05
}

/**
 * 解析 TXT：标题取文件名，没有章节也没有封面。
 */
export async function parseTxt(filePath: string): Promise<ParsedMeta> {
  // 读一下用来判断是不是文本
  const buf = await readFile(filePath)
  if (!looksLikeText(buf)) {
    throw new Error('这个文件不是纯文本，可能不是真正的 TXT')
  }

  return {
    format: 'txt',
    title: basename(filePath, '.txt') || '未命名',
    author: '',
    // TXT 是流式排版，没有页码也没有目录，
    // 总页数留空由用户自填，进度按百分比手动记。
    totalPages: undefined,
    chapters: []
  }
}
