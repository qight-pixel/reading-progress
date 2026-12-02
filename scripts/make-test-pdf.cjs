/**
 * 生成一个用于测试的最小 PDF（手写 PDF 语法，不依赖任何库）。
 *
 * 用途：验证 pdfjs 渲染路径（Windows 上唯一的 PDF 封面方案）。
 * 内容是一页带标题和色块的页面，方便肉眼看渲染对不对。
 *
 * 用法：
 *   node scripts/make-test-pdf.cjs [输出路径]
 */
const { writeFileSync } = require('fs')
const { join } = require('path')

const out = process.argv[2] || join(__dirname, '.tmp-cover-test.pdf')

/** 把文本转成 PDF 的字面字符串 */
function esc(s) {
  return s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
}

// 单页 PDF，612x792 (Letter)
const content = [
  '1 0 0 RG 0.25 0.35 0.9 rg',
  '60 560 492 120 re f',
  '1 1 1 rg',
  'BT /F1 34 Tf 92 620 Td (Test Book) Tj ET',
  '0.15 0.15 0.18 rg',
  'BT /F1 18 Tf 60 500 Td (Page one content) Tj ET',
  'BT /F1 14 Tf 60 470 Td (Rendered by pdfjs-dist for testing) Tj ET',
  '0.9 0.25 0.25 rg',
  '60 260 200 160 re f',
  '0.2 0.7 0.35 rg',
  '300 260 200 160 re f'
].join('\n')

const objects = [
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
  `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
]

let pdf = '%PDF-1.4\n'
const offsets = [0]
for (let i = 0; i < objects.length; i++) {
  offsets.push(pdf.length)
  pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`
}

const xrefPos = pdf.length
pdf += `xref\n0 ${objects.length + 1}\n`
pdf += '0000000000 65535 f \n'
for (let i = 1; i <= objects.length; i++) {
  pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
}
pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`

writeFileSync(out, pdf, 'latin1')
console.log(`已生成：${out} (${pdf.length} 字节)`)
