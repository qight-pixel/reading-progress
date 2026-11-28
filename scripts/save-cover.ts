/**
 * 把解析出的封面 data URL 存成图片文件，方便肉眼检查。
 * 用法：node scripts/.tmp-save-cover.cjs <pdf|epub> <输出图片>
 */
import { writeFileSync } from 'fs'
import { parseBook } from '../src/main/parser/index'

async function main(): Promise<void> {
  const [file, out] = process.argv.slice(2)
  if (!file || !out) {
    console.error('用法: <文件> <输出图片>')
    process.exit(1)
  }
  const meta = await parseBook(file)
  if (!meta.cover) {
    console.log('没有封面')
    return
  }
  const base64 = meta.cover.split(',')[1]
  writeFileSync(out, Buffer.from(base64, 'base64'))
  console.log('已保存:', out, Math.round(meta.cover.length / 1024), 'KB')
}

void main()
