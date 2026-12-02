/**
 * 手动验证脚本（开发用）：
 * 在临时 userData 里测 笔记图片存取 + 章节组内拖拽排序。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import { app } from 'electron'
import { randomUUID } from 'crypto'

app.setPath('userData', process.argv[2] ?? '/tmp/rp-note-test')

function assert(cond: boolean, msg: string): void {
  if (!cond) {
    console.error('  ✗ 断言失败:', msg)
    process.exitCode = 1
  } else {
    console.log('  ✓', msg)
  }
}

async function main(): Promise<void> {
  const { store } = await import('../src/main/store')
  const { saveNoteImage, readNoteImage, saveNoteImageFromDataUrl, noteImagesDir } =
    await import('../src/main/note-images')

  console.log('\n### 1. 笔记图片存取 ###')
  // 造一张 1x1 的 png
  const pngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
  const pngPath = join(app.getPath('userData'), 'test.png')
  mkdirSync(app.getPath('userData'), { recursive: true })
  writeFileSync(pngPath, Buffer.from(pngBase64, 'base64'))

  const saved = saveNoteImage(pngPath)
  assert(saved.startsWith('note-images/'), `图片存到缓存: ${saved}`)
  // 相对路径要拼回数据目录才对得上实际文件
  const savedAbs = join(app.getPath('userData'), saved)
  assert(existsSync(savedAbs), '缓存文件已落盘')

  const readBack = readNoteImage(saved)
  assert(!!readBack?.startsWith('data:image/png;base64,'), '能读回 data URL')

  // 从 data URL 存的应该是同一个文件（内容哈希）
  const saved2 = saveNoteImageFromDataUrl(`data:image/png;base64,${pngBase64}`)
  assert(saved2 === saved, `同一张图只存一份: ${saved2 === saved}`)

  // 换一张图应该是不同文件
  const other = saveNoteImageFromDataUrl(
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
  )
  assert(other !== saved, '不同的图存成不同文件')

  console.log('\n### 2. 笔记带图片 ###')
  const now = new Date().toISOString()
  const bookId = 'img-book'
  store.mutate((d) => {
    d.books.push({
      id: bookId,
      filePath: '/tmp/x.pdf',
      format: 'pdf',
      meta: { title: '带图的书', author: '', chapters: [] },
      progress: { percent: 0, chapterIndex: -1 },
      status: 'reading',
      tagIds: [],
      notes: [],
      addedAt: now,
      updatedAt: now
    })
  })

  store.mutate((d) => {
    const b = d.books.find((x) => x.id === bookId)!
    b.notes = [
      {
        id: 'n-img',
        text: '这是一条带图的笔记',
        createdAt: now,
        updatedAt: now,
        chapterIndex: 0,
        chapterTitle: '第一章',
        images: [saved]
      }
    ]
  })
  const note = store.get().books.find((x) => x.id === bookId)!.notes[0]
  assert(note.images?.length === 1, '笔记里存了图片')
  assert(note.images![0].startsWith('note-images/'), '存的是相对缓存路径而不是 data URL')

  // 数据文件里不能塞 data URL
  const dataFile = join(app.getPath('userData'), 'data', 'library.json')
  const raw = readFileSync(dataFile, 'utf-8')
  assert(!raw.includes('data:image'), '数据文件里没有 data URL')
  assert(raw.includes('"images"'), '数据文件里有 images 字段')
  console.log(`  数据文件大小: ${raw.length} 字节`)

  console.log('\n### 3. 章节组内拖拽排序 ###')
  // 三条笔记，同一个章节
  store.mutate((d) => {
    const b = d.books.find((x) => x.id === bookId)!
    b.notes = [
      { id: 'a', text: 'A', createdAt: '2026-01-03T00:00:00.000Z', updatedAt: '2026-01-03T00:00:00.000Z', chapterIndex: 0, chapterTitle: '第一章' },
      { id: 'b', text: 'B', createdAt: '2026-01-02T00:00:00.000Z', updatedAt: '2026-01-02T00:00:00.000Z', chapterIndex: 0, chapterTitle: '第一章' },
      { id: 'c', text: 'C', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', chapterIndex: 0, chapterTitle: '第一章' }
    ]
  })
  const { groupNotes } = await import('../src/renderer/src/components/notes')

  // 默认：时间倒序
  let g = groupNotes(store.get().books.find((x) => x.id === bookId)!.notes)
  assert(
    g[0].notes.map((n) => n.id).join(',') === 'a,b,c',
    `默认按时间倒序: ${g[0].notes.map((n) => n.id).join(',')}`
  )

  // 模拟拖拽：把 c 拖到最前
  store.mutate((d) => {
    const b = d.books.find((x) => x.id === bookId)!
    const ids = ['c', 'a', 'b']
    ids.forEach((id, i) => {
      b.notes.find((n) => n.id === id)!.sortOrder = i
    })
  })
  g = groupNotes(store.get().books.find((x) => x.id === bookId)!.notes)
  assert(
    g[0].notes.map((n) => n.id).join(',') === 'c,a,b',
    `拖拽后按手动顺序: ${g[0].notes.map((n) => n.id).join(',')}`
  )

  // 新加一条笔记（没有 sortOrder）应该排在拖过的前面
  store.mutate((d) => {
    const b = d.books.find((x) => x.id === bookId)!
    b.notes.push({
      id: 'd',
      text: 'D',
      createdAt: '2026-01-04T00:00:00.000Z',
      updatedAt: '2026-01-04T00:00:00.000Z',
      chapterIndex: 0,
      chapterTitle: '第一章'
    })
  })
  g = groupNotes(store.get().books.find((x) => x.id === bookId)!.notes)
  assert(
    g[0].notes.map((n) => n.id).join(',') === 'd,c,a,b',
    `新笔记排在拖过的前面: ${g[0].notes.map((n) => n.id).join(',')}`
  )

  // 其他章节不受影响
  store.mutate((d) => {
    const b = d.books.find((x) => x.id === bookId)!
    b.notes.push({
      id: 'e',
      text: 'E',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      chapterIndex: 1,
      chapterTitle: '第二章'
    })
  })
  g = groupNotes(store.get().books.find((x) => x.id === bookId)!.notes)
  assert(g.length === 2, `分成了 ${g.length} 组`)
  const g2 = g.find((x) => x.title === '第二章')!
  assert(g2.notes.length === 1 && g2.notes[0].id === 'e', '另一个章节不受影响')

  console.log('\n### 4. 图片缓存目录 ###')
  console.log('  缓存目录:', noteImagesDir())
  console.log('  文件数:', readFileSync ? 'ok' : '')
  console.log('  随机 id:', randomUUID().slice(0, 8))

  console.log(process.exitCode ? '\n❌ 有断言失败\n' : '\n✅ 全部通过\n')
}

void main()
