/**
 * 解析器测试脚本（开发用）
 * 用法：npx esbuild scripts/test-parser.ts --bundle --platform=node --format=esm \
 *        --outfile=scripts/.tmp-parser.mjs --external:pdfjs-dist && node scripts/.tmp-parser.mjs <文件...>
 */
import { parseBook } from '../src/main/parser/index'

async function main() {
  const files = process.argv.slice(2)
  if (files.length === 0) {
    console.error('请提供至少一个文件路径')
    process.exit(1)
  }

  for (const file of files) {
    console.log('\n' + '='.repeat(60))
    console.log('文件:', file)
    console.log('='.repeat(60))
    try {
      const meta = await parseBook(file)
      console.log('格式    :', meta.format)
      console.log('标题    :', meta.title)
      console.log('作者    :', meta.author || '(无)')
      console.log('总页数  :', meta.totalPages ?? '(无)')
      console.log('封面    :', meta.cover ? `有 (${Math.round(meta.cover.length / 1024)} KB data URL)` : '无')
      console.log(`章节    : ${meta.chapters.length} 个`)
      meta.chapters.slice(0, 8).forEach((c, i) => {
        console.log(`  ${i}. [${c.page ?? '-'}] ${c.title}`)
      })
      if (meta.chapters.length > 8) console.log(`  ... 还有 ${meta.chapters.length - 8} 个`)
    } catch (err) {
      console.error('失败:', err instanceof Error ? err.message : err)
    }
  }
}

void main()
