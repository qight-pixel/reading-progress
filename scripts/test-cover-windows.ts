/**
 * 回归测试：Windows 上封面提不出来的问题。
 *
 * 三个坑，每个都对应一个真实故障：
 *
 * 1) EPUB 里有多个 item 都标了 cover-image，
 *    其中一个是 XHTML 页面。取第一个会把 HTML 当图片存成封面。
 *    -> 检查 EPUB 封面必须是真图片（看文件头，不看扩展名）
 *
 * 2) 打包后 pdf.worker.mjs 没被打进去，
 *    pdfjs 抛 "Setting up fake worker failed"，整个 PDF 解析挂掉。
 *    -> 检查 worker 能就位，且 PDF 能解析出页数
 *
 * 3) 坏掉的封面（解码不了）被当成正常封面留着，
 *    界面上显示成灰色方块。
 *    -> 检查 isBlankCanvas 对解码不了的图返回 true
 *
 * 用法：
 *   npm run test:cover-windows
 */
import { existsSync } from 'fs'
import { join } from 'path'
import { extractEpubCover } from '../src/main/parser/cover'
import { isBlankCanvas, renderPdfCoverWithPdfjs } from '../src/main/parser/pdf-cover-pdfjs'
import { detectImageMime, looksLikeImage } from '../src/main/image-detect'

let failed = 0
function assert(cond: boolean, msg: string): void {
  if (!cond) {
    console.error(`✗ ${msg}`)
    failed++
  } else {
    console.log(`✓ ${msg}`)
  }
}

/** 造一个 HTML 冒充图片（就是实际发生的那种坏封面） */
function fakeHtmlImage(): Buffer {
  return Buffer.from(
    '<html xmlns="http://www.w3.org/1999/xhtml"><head><title>封面</title></head><body/></html>',
    'utf-8'
  )
}

async function main(): Promise<void> {
  console.log('### 1. 图片格式识别（靠文件头，不靠扩展名） ###')
  const { createCanvas } = await import('@napi-rs/canvas')
  const canvas = createCanvas(120, 180)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#3355aa'
  ctx.fillRect(0, 0, 120, 180)

  const png = canvas.toBuffer('image/png')
  const jpg = canvas.toBuffer('image/jpeg', 85)
  assert(detectImageMime(png) === 'image/png', `PNG 认出来了（${detectImageMime(png)}）`)
  assert(detectImageMime(jpg) === 'image/jpeg', `JPEG 认出来了（${detectImageMime(jpg)}）`)
  assert(!looksLikeImage(fakeHtmlImage()), 'HTML 不会被当成图片')
  assert(!looksLikeImage(Buffer.from('not an image at all', 'utf-8')), '随便一段文字不是图片')

  console.log('\n### 2. 坏封面不能被当成好封面 ###')
  assert(await isBlankCanvas(fakeHtmlImage()), 'HTML 冒充的封面被判定为坏图')
  const blankWhite = createCanvas(300, 400)
  blankWhite.getContext('2d').fillStyle = '#ffffff'
  blankWhite.getContext('2d').fillRect(0, 0, 300, 400)
  assert(await isBlankCanvas(blankWhite.toBuffer('image/png')), '纯白图判定为空白')
  assert(!(await isBlankCanvas(png)), '正常图不算空白')

  console.log('\n### 3. EPUB 封面必须是真图片 ###')
  const epubPath = join(__dirname, '.tmp-cover-test.epub')
  assert(existsSync(epubPath), '测试 EPUB 存在')
  const cover = await extractEpubCover(epubPath)
  assert(!!cover, 'EPUB 提取出了封面')
  if (cover) {
    const buf = Buffer.from(cover.split(',')[1], 'base64')
    assert(looksLikeImage(buf), `EPUB 封面是真图片（${detectImageMime(buf)}）`)
    // 关键是不能再选中 text/cover.xhtml（那个是 HTML）
    assert(
      buf.slice(0, 3).toString('hex') === 'ffd8ff',
      'EPUB 封面是 JPEG（不是 XHTML 页面）'
    )
  }

  console.log('\n### 4. PDF 能解析（worker 就位） ###')
  const testPdf = join(__dirname, '.tmp-cover-test.pdf')
  if (!existsSync(testPdf)) {
    const { execFileSync } = await import('child_process')
    execFileSync('node', [join(__dirname, 'make-test-pdf.cjs')], { stdio: 'ignore' })
  }
  assert(existsSync(testPdf), '测试 PDF 存在')

  const dataUrl = await renderPdfCoverWithPdfjs(testPdf, 600)
  assert(!!dataUrl, 'PDF 渲染出了封面（说明 worker 到位了）')
  if (dataUrl) {
    const buf = Buffer.from(dataUrl.split(',')[1], 'base64')
    assert(looksLikeImage(buf), '渲染结果是合法图片')
    assert(buf.length > 4096, `封面不是空白（${buf.length} 字节）`)
  }

  console.log(failed === 0 ? '\n✅ 全部通过' : `\n❌ ${failed} 项失败`)
  if (failed > 0) process.exit(1)
}

void main()
