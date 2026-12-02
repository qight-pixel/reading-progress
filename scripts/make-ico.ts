/**
 * 生成 Windows 用的多尺寸 .ico 文件。
 *
 * Windows 的图标需要包含多种尺寸（16/24/32/48/64/128/256），
 * electron-builder 虽然能自动转，但效果往往不好。
 * 这里直接从 build/icon.png 生成规范的 .ico。
 *
 * 用法：
 *   npm run icon:win
 */
import { readFileSync, writeFileSync, existsSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { createCanvas, loadImage } from '@napi-rs/canvas'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SRC = join(__dirname, '..', 'build', 'icon.png')
const OUT = join(__dirname, '..', 'build', 'icon.ico')

/** ico 里包含的尺寸 */
const SIZES = [16, 24, 32, 48, 64, 128, 256]

/**
 * 写一个 ICO 文件。
 *
 * ICO 结构：
 *  - 6 字节文件头
 *  - 每张图 16 字节的目录项
 *  - 每张图的数据（这里用 PNG 格式，Vista 之后都支持）
 */
function buildIco(images: { size: number; png: Buffer }[]): Buffer {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0) // 保留
  header.writeUInt16LE(1, 2) // 类型：1 = 图标
  header.writeUInt16LE(images.length, 4) // 图片数量

  const entries: Buffer[] = []
  let offset = 6 + images.length * 16

  for (const img of images) {
    const entry = Buffer.alloc(16)
    // 尺寸是 256 时写 0（ICO 规范里用 0 表示 256）
    entry.writeUInt8(img.size >= 256 ? 0 : img.size, 0)
    entry.writeUInt8(img.size >= 256 ? 0 : img.size, 1)
    entry.writeUInt8(0, 2) // 调色板颜色数
    entry.writeUInt8(0, 3) // 保留
    entry.writeUInt16LE(1, 4) // 颜色平面
    entry.writeUInt16LE(32, 6) // 位深
    entry.writeUInt32LE(img.png.length, 8) // 数据大小
    entry.writeUInt32LE(offset, 12) // 偏移
    entries.push(entry)
    offset += img.png.length
  }

  return Buffer.concat([header, ...entries, ...images.map((i) => i.png)])
}

async function main(): Promise<void> {
  if (!existsSync(SRC)) {
    console.error(`找不到源图标：${SRC}`)
    process.exit(1)
  }

  const src = await loadImage(readFileSync(SRC))
  console.log(`源图标：${src.width}x${src.height}`)

  const images: { size: number; png: Buffer }[] = []
  for (const size of SIZES) {
    const canvas = createCanvas(size, size)
    const ctx = canvas.getContext('2d')
    ctx.drawImage(src, 0, 0, size, size)
    images.push({ size, png: canvas.toBuffer('image/png') })
    console.log(`  ${size}x${size} ✓`)
  }

  writeFileSync(OUT, buildIco(images))
  console.log(`已生成：${OUT}`)
}

void main()
