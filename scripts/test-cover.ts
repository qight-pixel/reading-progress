/**
 * 验证 Windows 上的 PDF 封面渲染路径（pdfjs + canvas）。
 *
 * macOS 上会优先走原生 PDFKit，但 Windows 只能靠这条路径，
 * 所以这里直接测 pdfjs 这一层。
 *
 * 用法：
 *   npm run test:cover
 */
import { existsSync, writeFileSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { renderPdfCoverWithPdfjs } from '../src/main/parser/pdf-cover-pdfjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const OUT = join(__dirname, '.tmp-cover-test.png')

function assert(cond: boolean, msg: string): void {
  if (!cond) {
    console.error(`✗ ${msg}`)
    process.exitCode = 1
  } else {
    console.log(`✓ ${msg}`)
  }
}

/** 数一数图里有几个深色像素（用来确认文字真的画上去了） */
async function countDarkPixels(png: Buffer): Promise<number> {
  const img = await loadImage(png)
  const canvas = createCanvas(img.width, img.height)
  const ctx = canvas.getContext('2d')
  ctx.drawImage(img, 0, 0)
  const data = ctx.getImageData(0, 0, img.width, img.height).data
  let dark = 0
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] < 100 && data[i + 1] < 100 && data[i + 2] < 100) dark++
  }
  return dark
}

async function main(): Promise<void> {
  const pdfPath = join(__dirname, '.tmp-cover-test.pdf')
  if (!existsSync(pdfPath)) {
    console.error('没有测试 PDF，先跑 node scripts/make-test-pdf.cjs')
    process.exit(1)
  }

  console.log(`测试文件：${pdfPath}\n`)
  // 渲染得大一点，文字像素才够多、断言才可靠
  const dataUrl = await renderPdfCoverWithPdfjs(pdfPath, 1200)
  assert(!!dataUrl, 'pdfjs 渲染出了封面')

  if (!dataUrl) return

  assert(dataUrl.startsWith('data:image/png;base64,'), '结果是 PNG data URL')
  const buf = Buffer.from(dataUrl.split(',')[1], 'base64')
  writeFileSync(OUT, buf)
  // PNG 头：89 50 4E 47
  assert(
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47,
    '是合法的 PNG 文件'
  )
  assert(buf.length > 1000, `图片有内容（${buf.length} 字节）`)

  // 关键：文字必须真的画上去了。
  // 踩过的坑：disableFontFace 打开时 pdfjs 走 FontFace API，
  // 而 @napi-rs/canvas 没有 FontFace，文字全丢，只剩色块。
  const dark = await countDarkPixels(buf)
  assert(dark > 100, `文字渲染出来了（${dark} 个深色像素）`)
  console.log(`\n已保存：${OUT}`)
}

void main()
