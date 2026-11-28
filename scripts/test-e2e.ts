/**
 * 端到端测试（开发用）：直接调用主进程的核心逻辑，
 * 验证 解析 -> 存储 -> 进度更新 -> 标签 -> 持久化 的完整链路。
 */
import { readFileSync, existsSync } from 'fs'
import { join } from 'path'
import { app } from 'electron'
import { parseBook } from '../src/main/parser/index'
import { createBook, formatOf } from '../src/main/book'
import { store } from '../src/main/store'
import { saveCover, readCover } from '../src/main/covers'

function assert(cond: boolean, msg: string): void {
  if (!cond) {
    console.error('  ✗ 断言失败:', msg)
    process.exitCode = 1
  } else {
    console.log('  ✓', msg)
  }
}

async function main(): Promise<void> {
  const files = process.argv.slice(2)
  if (files.length === 0) {
    console.error('请提供文件路径')
    process.exit(1)
  }

  console.log('\n### 1. 解析 + 添加 ###')
  const added: any[] = []
  for (const file of files) {
    const parsed = await parseBook(file)
    console.log(`\n${file.split('/').pop()}`)
    assert(parsed.title.length > 0, `标题: ${parsed.title}`)
    assert(!!parsed.cover, '封面已提取')
    if (parsed.format === 'epub') {
      // EPUB 应能解析出目录
      assert(parsed.chapters.length > 0, `章节数: ${parsed.chapters.length}`)
    } else {
      // PDF 的书签是可选的，没有书签时章节为 0 属正常
      console.log(`  · 章节数: ${parsed.chapters.length}（PDF 书签可选）`)
    }

    const book = createBook(file, parsed)
    if (book.cover?.startsWith('data:')) {
      book.cover = saveCover(file, book.cover)
    }
    store.mutate((d) => {
      d.books.push(book)
    })
    added.push(book)
  }

  console.log('\n### 2. 封面落盘 ###')
  for (const b of added) {
    assert(b.cover.startsWith('file://'), `封面缓存路径: ${b.cover}`)
    assert(readCover(b.cover)!.startsWith('data:image/'), '封面可读回 data URL')
  }

  console.log('\n### 3. 进度更新 ###')
  const target = added[0]
  const chapterIdx = Math.min(1, target.meta.chapters.length - 1)
  const updated = store.mutate((d) => {
    const b = d.books.find((x) => x.id === target.id)!
    b.progress.percent = 42.5
    b.progress.chapterIndex = chapterIdx
    b.progress.chapterTitle = b.meta.chapters[chapterIdx].title
    b.status = 'reading'
    b.updatedAt = new Date().toISOString()
    return b
  })
  assert(updated.progress.percent === 42.5, '百分比已保存')
  assert(
    updated.progress.chapterTitle === updated.meta.chapters[chapterIdx].title,
    `章节标题快照: ${updated.progress.chapterTitle}`
  )
  assert(updated.status === 'reading', '状态已保存')

  console.log('\n### 4. 标签 ###')
  const tag = store.mutate((d) => {
    const t = { id: 'tag-test-1', name: '测试标签', color: '#0a84ff' }
    d.tags.push(t)
    d.books[0].tagIds = [t.id]
    return t
  })
  assert(store.get().books[0].tagIds.includes(tag.id), '书籍已关联标签')
  assert(store.get().tags.length === 1, '标签已创建')

  console.log('\n### 5. 持久化到磁盘 ###')
  const dataFile = join(app.getPath('userData'), 'data', 'library.json')
  assert(existsSync(dataFile), `数据文件存在: ${dataFile}`)
  const raw = JSON.parse(readFileSync(dataFile, 'utf-8'))
  assert(raw.books.length === added.length, `磁盘上书籍数: ${raw.books.length}`)
  assert(raw.books[0].progress.percent === 42.5, '磁盘上进度正确')
  assert(raw.books[0].cover.startsWith('file://'), '磁盘上封面是路径而非 data URL')
  console.log(`  数据文件大小: ${readFileSync(dataFile, 'utf-8').length} 字节`)

  console.log('\n### 6. 格式判定 ###')
  assert(formatOf('/x/a.pdf') === 'pdf', 'PDF 识别')
  assert(formatOf('/x/a.EPUB') === 'epub', 'EPUB 识别（大小写）')
  assert(formatOf('/x/a.txt') === null, '非电子书返回 null')

  console.log(process.exitCode ? '\n❌ 有断言失败\n' : '\n✅ 全部通过\n')
}

void main()
