/**
 * 测试 TXT 解析和封面缩放。
 *
 * 用法：
 *   npm run test:txt
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { looksLikeText, parseTxt } from '../src/main/parser/txt'

const __dirname = dirname(fileURLToPath(import.meta.url))
const TMP = join(__dirname, '.tmp-txt-test')

let failed = 0
function assert(cond: boolean, msg: string): void {
  if (!cond) {
    console.error(`✗ ${msg}`)
    failed++
  } else {
    console.log(`✓ ${msg}`)
  }
}

async function main(): Promise<void> {
  rmSync(TMP, { recursive: true, force: true })
  mkdirSync(TMP, { recursive: true })

  console.log('### 1. 判断是不是纯文本 ###')
  assert(looksLikeText(Buffer.from('hello world\n你好世界\n')), '普通文本是文本')
  assert(looksLikeText(Buffer.alloc(0)), '空文件算文本')
  assert(looksLikeText(Buffer.from('中文内容，只有可打印字符')), '纯中文也算文本')
  // PNG 的头部带 NUL 字节
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  assert(!looksLikeText(pngMagic), 'PNG 二进制不是文本')

  console.log('\n### 2. 解析 TXT ###')
  const txtPath = join(TMP, '三体.txt')
  writeFileSync(txtPath, '第一章  科学边界\n\n内容...\n\n第二章  黑暗森林\n', 'utf-8')
  const meta = await parseTxt(txtPath)
  assert(meta.format === 'txt', `格式是 txt：${meta.format}`)
  assert(meta.title === '三体', `标题取文件名：${meta.title}`)
  assert(meta.author === '', '作者留空')
  assert(meta.chapters.length === 0, '没有章节（用户自己填）')
  assert(meta.totalPages === undefined, '总页数留空')
  assert(!meta.cover, '没有封面')

  console.log('\n### 3. 二进制文件伪装成 TXT ###')
  const fakeTxt = join(TMP, 'fake.txt')
  writeFileSync(fakeTxt, Buffer.concat([pngMagic, Buffer.alloc(1000, 0)]))
  let threw = false
  try {
    await parseTxt(fakeTxt)
  } catch {
    threw = true
  }
  assert(threw, '伪装成 txt 的二进制文件会报错')

  console.log('\n### 4. GBK 编码的中文 TXT ###')
  // "第一章" 的 GBK 编码
  const gbk = Buffer.from([0xd5, 0xc2, 0xb5, 0xda, 0x2e, 0x20, 0xd6, 0xd0])
  const gbkPath = join(TMP, 'gbk.txt')
  writeFileSync(gbkPath, gbk)
  // 判文本只看字节分布，GBK 中文也算文本
  assert(looksLikeText(gbk), 'GBK 中文被识别为文本（不会误报）')
  const gbkMeta = await parseTxt(gbkPath)
  assert(gbkMeta.title === 'gbk', `标题还是文件名：${gbkMeta.title}`)

  rmSync(TMP, { recursive: true, force: true })

  if (failed > 0) {
    console.error(`\n❌ ${failed} 项断言失败`)
    process.exit(1)
  }
  console.log('\n✅ 全部通过')
}

void main()
