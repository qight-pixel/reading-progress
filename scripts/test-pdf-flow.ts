/**
 * 测试 PDF 解析 + 封面渲染的完整流程。
 *
 * 重点：连续两次 getDocument 不能再炸。
 *
 * 踩过的坑（Windows 上所有 PDF 封面都是空白/纯色方块）：
 * pdfjs 默认开 worker，canvas 对象没法结构化克隆传输，
 * 连续两次 getDocument 时第二次抛
 * "Cannot transfer object of unsupported type."。
 * 而 parsePdf() 和 renderPdfCover() 正好是连续两次调用。
 *
 * 用法：
 *   npm run test:pdf-flow
 */
import { existsSync } from 'fs'
import { join } from 'path'
import { parsePdf } from '../src/main/parser/pdf'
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

async function main(): Promise<void> {
  const testPdf = join(__dirname, '.tmp-cover-test.pdf')
  if (!existsSync(testPdf)) {
    const { execFileSync } = await import('child_process')
    execFileSync('node', [join(__dirname, 'make-test-pdf.cjs')], { stdio: 'ignore' })
  }
  assert(existsSync(testPdf), '测试 PDF 存在')

  console.log('\n### 1. parsePdf（第一次 getDocument）###')
  const meta = await parsePdf(testPdf)
  assert(meta.format === 'pdf', `格式是 pdf：${meta.format}`)
  assert(!!meta.title, `标题：${meta.title}`)

  console.log('\n### 2. 紧接着渲染封面（第二次 getDocument）###')
  const cover = await renderPdfCoverWithPdfjs(testPdf, 600)
  assert(!!cover, '第二次调用也成功了（连续调用不再炸）')

  if (cover) {
    const buf = Buffer.from(cover.split(',')[1], 'base64')
    console.log(`  封面大小：${buf.length} 字节`)
    assert(buf.length > 4096, `封面不是空白小图（${buf.length} 字节）`)
    assert(!(await isBlankCanvas(buf)), '不是空白图')
  }

  console.log('\n### 3. 反复调用都稳定 ###')
  for (let i = 0; i < 3; i++) {
    const c = await renderPdfCoverWithPdfjs(testPdf, 600)
    assert(!!c, `第 ${i + 1} 次渲染成功`)
  }

  console.log('\n### 4. parsePdf 自带的封面也是好的 ###')
  // parsePdf 内部会调 renderPdfCover
  const meta2 = await parsePdf(testPdf)
  if (meta2.cover) {
    const buf = Buffer.from(meta2.cover.split(',')[1], 'base64')
    assert(buf.length > 4096, `parsePdf 拿到的封面正常（${buf.length} 字节）`)
    assert(!(await isBlankCanvas(buf)), 'parsePdf 拿到的封面不是空白')
  } else {
    assert(false, 'parsePdf 应该能拿到封面')
  }

  if (failed > 0) {
    console.error(`\n❌ ${failed} 项断言失败`)
    process.exit(1)
  }
  console.log('\n✅ 全部通过')
}

void main()
