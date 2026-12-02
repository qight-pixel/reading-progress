/**
 * 测试封面缩放。
 *
 * EPUB 里嵌的封面动辄 1400x2100、2MB+，
 * 原样存下来又占空间又让 <img> 卡一下。
 * 这里验证缩放逻辑确实把大图压下来了。
 *
 * 用法：
 *   npm run test:cover-scale
 */
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { downscaleCover, MAX_COVER_EDGE } from '../src/main/image-resize'

let failed = 0
function assert(cond: boolean, msg: string): void {
  if (!cond) {
    console.error(`✗ ${msg}`)
    failed++
  } else {
    console.log(`✓ ${msg}`)
  }
}

/** 造一张指定大小的图片，返回 data URL */
function makeImage(w: number, h: number): string {
  const canvas = createCanvas(w, h)
  const ctx = canvas.getContext('2d')
  // 画点东西，别是纯色（纯色压缩得太小，测不出效果）
  ctx.fillStyle = '#123456'
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#ff0000'
  for (let i = 0; i < 200; i++) {
    ctx.fillRect((i * 37) % w, (i * 53) % h, 20, 20)
  }
  const png = canvas.toBuffer('image/png')
  return `data:image/png;base64,${png.toString('base64')}`
}

async function main(): Promise<void> {
  console.log('### 1. 大图缩放 ###')
  const big = makeImage(1400, 2100)
  const before = big.length
  console.log(`  原图 data URL: ${(before / 1024).toFixed(0)} KB`)

  const scaled = await downscaleCover(big)
  const after = scaled.length
  console.log(`  缩后 data URL: ${(after / 1024).toFixed(0)} KB`)

  assert(after < before, `体积变小了（${(before / 1024).toFixed(0)}KB → ${(after / 1024).toFixed(0)}KB）`)

  const out = Buffer.from(scaled.split(',')[1], 'base64')
  const img = await loadImage(out)
  assert(img.height === MAX_COVER_EDGE, `高度缩到上限（${img.height}）`)
  assert(img.width === 400, `宽度按比例缩放（${img.width}）`)
  assert(
    out[0] === 0x89 && out[1] === 0x50 && out[2] === 0x4e && out[3] === 0x47,
    '是合法的 PNG'
  )

  console.log('\n### 2. 小图不动 ###')
  const small = makeImage(300, 400)
  const result = await downscaleCover(small)
  assert(result === small, '本来就够小的图原样返回（不重新编码）')

  console.log('\n### 3. 异常输入不炸 ###')
  const garbage = await downscaleCover('not-a-data-url')
  assert(garbage === 'not-a-data-url', '不是 data URL 就原样返回')
  const broken = await downscaleCover('data:image/png;base64,bm90YXJlYWxpbmc=')
  assert(broken.startsWith('data:image/png;base64,'), '坏数据也不会抛异常')

  if (failed > 0) {
    console.error(`\n❌ ${failed} 项断言失败`)
    process.exit(1)
  }
  console.log('\n✅ 全部通过')
}

void main()
