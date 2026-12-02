/**
 * 用真实的书验证修复效果。
 *
 * 指定的这些文件就是用户 Windows 上出问题的那几本。
 * 跑法：
 *   npm run test:cover-real
 */
import { existsSync } from 'fs'
import { join } from 'path'
import { extractEpubCover } from '../src/main/parser/cover'
import { parsePdf } from '../src/main/parser/pdf'
import { renderPdfCoverWithPdfjs } from '../src/main/parser/pdf-cover-pdfjs'
import { detectImageMime, looksLikeImage } from '../src/main/image-detect'

const HOME = process.env.HOME ?? ''

const REAL_FILES = [
  {
    label: '穿衣自由（EPUB，问题书）',
    path: join(HOME, 'Downloads', '穿衣自由 (韦罗妮克·海兰) (z-library.sk, 1lib.sk, z-lib.sk).epub')
  },
  {
    label: '穿衣自由（PDF，问题书）',
    path: join(HOME, 'Downloads', '穿衣自由 (韦罗妮克·海兰) (z-library.sk, 1lib.sk, z-lib.sk).pdf')
  },
  {
    label: '情感的迷惘（EPUB，问题书）',
    path: join(HOME, 'Downloads', '情感的迷惘 (斯蒂芬·茨威格) (z-library.sk, 1lib.sk, z-lib.sk).epub')
  }
]

let failed = 0

async function main(): Promise<void> {
  for (const file of REAL_FILES) {
    console.log(`\n=== ${file.label} ===`)
    if (!existsSync(file.path)) {
      console.log(`  跳过（文件不存在：${file.path}）`)
      continue
    }

    if (file.path.toLowerCase().endsWith('.epub')) {
      const cover = await extractEpubCover(file.path)
      if (!cover) {
        console.error('  ✗ 没提取出封面')
        failed++
        continue
      }
      const buf = Buffer.from(cover.split(',')[1], 'base64')
      const mime = detectImageMime(buf)
      console.log(`  封面：${mime}，${buf.length} 字节`)
      if (!mime) {
        console.error('  ✗ 封面不是图片（这就是 bug）')
        failed++
      } else {
        console.log('  ✓ 封面是合法图片')
      }
    } else {
      const meta = await parsePdf(file.path)
      console.log(`  页数：${meta.totalPages ?? '（拿不到）'}`)
      console.log(`  章节：${meta.chapters.length}`)
      if (!meta.totalPages) {
        console.error('  ✗ 解析不出页数（worker 没就位）')
        failed++
      } else {
        console.log('  ✓ PDF 解析正常')
      }

      const cover = await renderPdfCoverWithPdfjs(file.path)
      if (!cover) {
        console.error('  ✗ 渲染不出封面')
        failed++
      } else {
        const buf = Buffer.from(cover.split(',')[1], 'base64')
        const mime = detectImageMime(buf)
        console.log(`  封面：${mime}，${buf.length} 字节`)
        if (!mime || !looksLikeImage(buf)) {
          console.error('  ✗ 封面不是图片')
          failed++
        } else {
          console.log('  ✓ 封面是合法图片')
        }
      }
    }
  }

  console.log(failed === 0 ? '\n✅ 全部通过' : `\n❌ ${failed} 项失败`)
  if (failed > 0) process.exit(1)
}

void main()
