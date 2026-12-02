/**
 * 测试 PDF 封面渲染（pdfjs 路径）。
 *
 * 重点验证两件事：
 * 1. 自定义 CanvasFactory 能正常渲染（不依赖 pdfjs 从打包路径解析 canvas）
 * 2. 空白结果会被识别出来，不会当成封面存下去
 *
 * 用法：
 *   npm run test:pdf-cover
 */
import { existsSync } from 'fs'
import { join } from 'path'
import { renderPdfCoverWithPdfjs, isBlankCanvas } from '../src/main/parser/pdf-cover-pdfjs'

let failed = 0
function assert(cond: boolean, msg: string): void {
  if (!cond) {
    console.error(`✗ ${msg}`)
    failed++
  } else {
    console.log(`✓ ${msg}`)
  }
}

/** 造一个只有一页纯白内容的 PDF */
async function makeWhitePdf(): Promise<string> {
  const { execFileSync } = await import('child_process')
  const script = join(__dirname, 'make-test-pdf.cjs')
  const out = join(__dirname, '.tmp-white.pdf')
  execFileSync('node', [script], { stdio: 'ignore' })
  return out
}

async function main(): Promise<void> {
  const testPdf = join(__dirname, '.tmp-cover-test.pdf')

  console.log('### 1. 渲染真实 PDF ###')
  if (!existsSync(testPdf)) {
    const { execFileSync } = await import('child_process')
    execFileSync('node', [join(__dirname, 'make-test-pdf.cjs')], { stdio: 'ignore' })
  }
  assert(existsSync(testPdf), '测试 PDF 存在')

  const dataUrl = await renderPdfCoverWithPdfjs(testPdf, 600)
  assert(!!dataUrl, '渲染出了封面')
  if (dataUrl) {
    const buf = Buffer.from(dataUrl.split(',')[1], 'base64')
    console.log(`  大小：${buf.length} 字节`)
    assert(buf.length > 4096, `封面不是空白（${buf.length} 字节）`)
    assert(
      buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47,
      '是合法的 PNG'
    )
    const blank = await isBlankCanvas(buf)
    assert(!blank, '不是空白图')
  }

  console.log('\n### 2. 空白检测 ###')
  const { createCanvas } = await import('@napi-rs/canvas')
  const white = createCanvas(300, 400)
  white.getContext('2d').fillStyle = '#ffffff'
  white.getContext('2d').fillRect(0, 0, 300, 400)
  const whiteBuf = white.toBuffer('image/png')
  assert(await isBlankCanvas(whiteBuf), '纯白图被识别为空白')

  // 有内容的图
  const colorful = createCanvas(300, 400)
  const ctx = colorful.getContext('2d')
  ctx.fillStyle = '#ff0000'
  ctx.fillRect(0, 0, 300, 400)
  ctx.fillStyle = '#00ff00'
  ctx.fillRect(50, 50, 200, 200)
  assert(!(await isBlankCanvas(colorful.toBuffer('image/png'))), '有内容的图不算空白')

  console.log('\n### 3. 文件不存在时报错而不是崩 ###')
  const missing = await renderPdfCoverWithPdfjs('/tmp/definitely-not-exist.pdf', 600)
  assert(missing === undefined, '返回 undefined（调用方可以降级）')

  if (failed > 0) {
    console.error(`\n❌ ${failed} 项断言失败`)
    process.exit(1)
  }
  console.log('\n✅ 全部通过')
}

void main()
