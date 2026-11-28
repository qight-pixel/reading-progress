/**
 * 往真实应用数据目录里塞几本书，方便验证界面。
 * 用法：npx esbuild scripts/seed.ts --bundle --platform=node --format=cjs \
 *        --outfile=scripts/.tmp-seed.cjs --external:pdfjs-dist \
 *        --alias:electron=./scripts/electron-stub.ts && node scripts/.tmp-seed.cjs <文件...>
 */
import { app } from 'electron'
import { parseBook } from '../src/main/parser/index'
import { createBook } from '../src/main/book'
import { store } from '../src/main/store'
import { saveCover } from '../src/main/covers'

async function main(): Promise<void> {
  const files = process.argv.slice(2)
  for (const file of files) {
    const parsed = await parseBook(file)
    const book = createBook(file, parsed)
    if (book.cover?.startsWith('data:')) {
      book.cover = saveCover(file, book.cover)
    }
    // 造一些不同的进度和状态，方便看界面效果
    const idx = store.get().books.length
    book.progress.percent = [0, 23.5, 68, 100][idx % 4]
    book.progress.chapterIndex = Math.min(idx, book.meta.chapters.length - 1)
    book.progress.chapterTitle = book.meta.chapters[book.progress.chapterIndex]?.title
    book.status = (['reading', 'reading', 'finished', 'want'] as const)[idx % 4]
    book.progress.lastReadAt = new Date().toISOString()

    store.mutate((d) => {
      d.books.push(book)
    })
    console.log(`已加入: ${book.meta.title}`)
  }

  // 造几个标签
  const tagNames = [
    { name: '文学', color: '#0a84ff' },
    { name: '设计', color: '#bf5af2' },
    { name: '在读', color: '#30d158' }
  ]
  store.mutate((d) => {
    for (const t of tagNames) {
      if (!d.tags.some((x) => x.name === t.name)) {
        d.tags.push({ id: `seed-${t.name}`, ...t })
      }
    }
    // 给第一本书打个标签
    if (d.books[0]) d.books[0].tagIds = ['seed-文学']
    if (d.books[1]) d.books[1].tagIds = ['seed-设计', 'seed-在读']
  })

  console.log(`\n数据目录: ${app.getPath('userData')}`)
  console.log(`书籍数: ${store.get().books.length}`)
}

void main()
