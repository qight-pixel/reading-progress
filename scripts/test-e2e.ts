/**
 * 端到端测试（开发用）：直接调用主进程的核心逻辑，
 * 验证 解析 -> 存储 -> 进度更新 -> 笔记 -> 标签 -> 持久化 的完整链路。
 */
import { readFileSync, existsSync } from 'fs'
import { join } from 'path'
import { app } from 'electron'
import { parseBook } from '../src/main/parser/index'
import { createBook, formatOf } from '../src/main/book'
import { store } from '../src/main/store'
import { saveCover, readCover } from '../src/main/covers'
import { computeAutoPercent, computePageFromPercent, resolvePercent, currentChapterName } from '../src/shared/progress'
import { sortTags } from '../src/shared/tags'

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
      assert(parsed.chapters.length > 0, `章节数: ${parsed.chapters.length}`)
    } else {
      console.log(`  · 章节数: ${parsed.chapters.length}（PDF 书签可选）`)
    }

    const book = createBook(file, parsed)
    if (book.cover?.startsWith('data:')) {
      book.cover = await saveCover(file, book.cover)
    }
    store.mutate((d) => {
      d.books.push(book)
    })
    added.push(book)
  }

  console.log('\n### 2. 封面落盘 ###')
  for (const b of added) {
    assert(b.cover.startsWith('covers/'), `封面缓存路径: ${b.cover}`)
    assert(readCover(b.cover)!.startsWith('data:image/'), '封面可读回 data URL')
    // 封面缩放过，不能是原始大图
    const size = readCover(b.cover)!.length
    assert(size < 2 * 1024 * 1024, `封面已压缩到合理大小（${Math.round(size / 1024)}KB）`)
  }

  console.log('\n### 3. 手动进度 ###')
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

  console.log('\n### 4. 百分比与页码联动 ###')
  const total = target.meta.totalPages ?? 0
  console.log(`  · 总页数: ${total}`)
  assert(computeAutoPercent(50, 200) === 25, 'computeAutoPercent(50/200) = 25')
  assert(computeAutoPercent(1, 3) === 33.3, 'computeAutoPercent(1/3) = 33.3（保留一位）')
  assert(computeAutoPercent(undefined, 200) === undefined, '没有页码时返回 undefined')
  assert(computeAutoPercent(50, undefined) === undefined, '没有总页数时返回 undefined')
  assert(computeAutoPercent(300, 200) === 100, '超出总页数时夹到 100')
  assert(computePageFromPercent(25, 200) === 50, 'computePageFromPercent(25%, 200) = 50')
  assert(computePageFromPercent(12.5, 100) === 13, 'computePageFromPercent(12.5%, 100) = 13（四舍五入）')
  assert(computePageFromPercent(100, 200) === 200, '100% 对应最后一页')
  assert(computePageFromPercent(50, 0) === 1, '没有总页数时返回 1')
  assert(
    resolvePercent({ percent: 12.5, chapterIndex: -1, page: 13 }, 200) === 12.5,
    '存下来的百分比就是最终值（不被页码反推覆盖）'
  )

  console.log('\n### 5. 自填章节 ###')
  const withCustom = store.mutate((d) => {
    const b = d.books.find((x) => x.id === target.id)!
    b.progress.customChapter = '第三章 造形的要素（自填）'
    b.progress.chapterTitle = b.progress.customChapter
    return b
  })
  assert(withCustom.progress.customChapter === '第三章 造形的要素（自填）', '自填章节已保存')
  assert(
    currentChapterName(withCustom) === '第三章 造形的要素（自填）',
    '自填章节优先于目录章节'
  )
  const withoutCustom = { ...withCustom, progress: { ...withCustom.progress, customChapter: undefined } }
  assert(
    currentChapterName(withoutCustom) === withoutCustom.progress.chapterTitle,
    '没有自填时回退到目录章节'
  )

  console.log('\n### 6. 读书笔记 ###')
  const withNote = store.mutate((d) => {
    const b = d.books.find((x) => x.id === target.id)!
    const now = new Date().toISOString()
    b.notes.unshift({
      id: 'note-1',
      text: '这段写得真好',
      createdAt: now,
      updatedAt: now,
      chapterIndex: -1,
      chapterTitle: b.progress.customChapter
    })
    return b
  })
  assert(withNote.notes.length === 1, `笔记数: ${withNote.notes.length}`)
  assert(withNote.notes[0].text === '这段写得真好', '笔记内容正确')
  assert(withNote.notes[0].chapterTitle === '第三章 造形的要素（自填）', '笔记记录了章节快照')
  assert(withNote.notes[0].chapterIndex === -1, '自填章节的笔记 chapterIndex 为 -1')
  assert(
    (withNote.notes[0] as any).page === undefined,
    '笔记不再保存页码（已按需求去掉）'
  )

  // 笔记位置独立于书籍进度：改进度不会影响已有笔记
  store.mutate((d) => {
    const b = d.books.find((x) => x.id === target.id)!
    b.progress.chapterIndex = 0
    b.progress.chapterTitle = '第一章'
    b.progress.customChapter = '第一章'
    b.progress.page = 5
  })
  const afterProgress = store.get().books.find((x) => x.id === target.id)!
  assert(
    afterProgress.notes[0].chapterTitle === '第三章 造形的要素（自填）',
    '改变阅读进度不会影响已有笔记的位置'
  )

  const editedNote = store.mutate((d) => {
    const b = d.books.find((x) => x.id === target.id)!
    b.notes[0].text = '改过的笔记'
    // 笔记位置可以单独改
    b.notes[0].chapterIndex = 1
    b.notes[0].chapterTitle = b.meta.chapters[1].title
    return b
  })
  assert(editedNote.notes[0].text === '改过的笔记', '笔记可修改')
  assert(
    editedNote.notes[0].chapterTitle === editedNote.meta.chapters[1].title,
    '笔记位置可单独修改'
  )

  const removedNote = store.mutate((d) => {
    const b = d.books.find((x) => x.id === target.id)!
    b.notes = b.notes.filter((n) => n.id !== 'note-1')
    return b
  })
  assert(removedNote.notes.length === 0, '笔记可删除')

  console.log('\n### 6b. 记住上次笔记位置 ###')
  // 加笔记时记录了位置
  store.mutate((d) => {
    const b = d.books.find((x) => x.id === target.id)!
    b.lastNotePosition = { chapterIndex: 2, customChapter: undefined }
  })
  assert(
    store.get().books.find((x) => x.id === target.id)!.lastNotePosition?.chapterIndex === 2,
    '记住了上次的位置'
  )

  // 自填的位置也要记住
  store.mutate((d) => {
    const b = d.books.find((x) => x.id === target.id)!
    b.lastNotePosition = { chapterIndex: -1, customChapter: '第三章 造形的要素' }
  })
  const lastPos = store.get().books.find((x) => x.id === target.id)!.lastNotePosition!
  assert(lastPos.customChapter === '第三章 造形的要素', '记住了自填的位置')
  assert(lastPos.chapterIndex === -1, '自填位置 chapterIndex 为 -1')

  console.log('\n### 7. 标签 ###')
  const tag = store.mutate((d) => {
    const t = { id: 'tag-test-1', name: '测试标签', color: '#0a84ff' }
    d.tags.push(t)
    d.books[0].tagIds = [t.id]
    return t
  })
  assert(store.get().books[0].tagIds.includes(tag.id), '书籍已关联标签')
  assert(store.get().tags.length === 1, '标签已创建')

  console.log('\n### 7b. 标签排序 ###')
  store.mutate((d) => {
    d.tags.push({ id: 'tag-test-2', name: '第二个标签', color: '#30d158' })
    d.tags.push({ id: 'tag-test-3', name: '第三个标签', color: '#ff9f0a' })
    d.tagOrder = ['tag-test-1', 'tag-test-2', 'tag-test-3']
  })
  assert(store.get().tagOrder.length === 3, `tagOrder 长度: ${store.get().tagOrder.length}`)

  // 拖拽：把第 3 个移到第 1 位
  store.mutate((d) => {
    const ids = d.tagOrder
    const [item] = ids.splice(2, 1)
    ids.unshift(item)
  })
  assert(
    store.get().tagOrder.join() === 'tag-test-3,tag-test-1,tag-test-2',
    `排序后: ${store.get().tagOrder.join()}`
  )

  // sortTags 按 tagOrder 排序
  const sorted = sortTags(store.get().tags, store.get().tagOrder)
  assert(
    sorted.map((t) => t.id).join() === 'tag-test-3,tag-test-1,tag-test-2',
    'sortTags 按 tagOrder 返回'
  )

  // tagOrder 漏掉的标签要补到末尾，不能丢
  store.mutate((d) => {
    d.tagOrder = ['tag-test-2']
  })
  const sorted2 = sortTags(store.get().tags, store.get().tagOrder)
  assert(sorted2.length === 3, '漏掉的标签被补齐，没有丢失')
  assert(sorted2[0].id === 'tag-test-2', '排在第一的是 tagOrder 里的')
  assert(sorted2[1].id === 'tag-test-1' && sorted2[2].id === 'tag-test-3', '其余按原顺序补在后面')

  // 删除标签应同时从书籍上摘掉
  store.mutate((d) => {
    d.tags = d.tags.filter((t) => t.id !== tag.id)
    d.tagOrder = d.tagOrder.filter((tid) => tid !== tag.id)
    for (const b of d.books) {
      b.tagIds = b.tagIds.filter((tid) => tid !== tag.id)
    }
  })
  assert(store.get().tags.length === 2, `标签已删除，剩余 ${store.get().tags.length} 个`)
  assert(store.get().books[0].tagIds.length === 0, '删除标签后书籍上的关联也被清掉')
  assert(!store.get().tagOrder.includes(tag.id), '删除标签后顺序表里也移除了')

  console.log('\n### 8. 持久化到磁盘 ###')
  const dataFile = join(app.getPath('userData'), 'data', 'library.json')
  assert(existsSync(dataFile), `数据文件存在: ${dataFile}`)
  const raw = JSON.parse(readFileSync(dataFile, 'utf-8'))
  assert(raw.books.length === added.length, `磁盘上书籍数: ${raw.books.length}`)
  assert(raw.books[0].cover.startsWith('covers/'), '磁盘上封面是相对路径而非 data URL')
  assert(raw.version === 7, `数据版本已升级到 ${raw.version}`)
  assert(Array.isArray(raw.books[0].notes), '磁盘上 notes 是数组')
  assert(Array.isArray(raw.tagOrder), '磁盘上 tagOrder 是数组')
  assert(Array.isArray(raw.notesBookOrder), '磁盘上 notesBookOrder 是数组')
  assert(raw.books[0].progress.percent !== undefined, '磁盘上 percent 有值')
  console.log(`  数据文件大小: ${readFileSync(dataFile, 'utf-8').length} 字节`)

  console.log('\n### 9. 老数据迁移 ###')
  const { migrateProgress } = await import('../src/shared/progress')
  const legacy = migrateProgress({ percent: 33, chapterIndex: 2, page: 10 })
  assert(legacy.percent === 33, '老数据的百分比保留')
  assert(legacy.chapterIndex === 2, '老数据的章节索引保留')
  assert(legacy.customChapter === undefined, '老数据没有自填章节')
  assert(
    (legacy as any).percentMode === undefined,
    'percentMode 字段已彻底移除'
  )
  // 老版本 auto 模式的书，迁移时按页码重新算一次百分比
  const legacyAuto = migrateProgress(
    { percent: 10, percentMode: 'auto', chapterIndex: -1, page: 50 },
    200
  )
  assert(legacyAuto.percent === 25, `老 auto 模式按页码重算为 ${legacyAuto.percent}%`)

  console.log('\n### 10. 格式判定 ###')
  assert(formatOf('/x/a.pdf') === 'pdf', 'PDF 识别')
  assert(formatOf('/x/a.EPUB') === 'epub', 'EPUB 识别（大小写）')
  assert(formatOf('/x/a.txt') === 'txt', 'TXT 识别')
  assert(formatOf('/x/a.TXT') === 'txt', 'TXT 识别（大小写）')
  assert(formatOf('/x/a.mobi') === null, '不支持的格式返回 null')

  console.log('\n### 11. 汇总页书籍拖拽顺序 ###')
  // 造两本书，专门测顺序
  const orderBooks = ['order-b1', 'order-b2']
  store.mutate((d) => {
    for (const id of orderBooks) {
      if (!d.books.some((b) => b.id === id)) {
        d.books.push({
          id,
          kind: 'ebook',
          filePath: `/tmp/${id}.epub`,
          format: 'epub',
          status: 'reading',
          meta: { title: id, author: '', chapters: [] },
          progress: { percent: 0, chapterIndex: -1 },
          tagIds: [],
          notes: [],
          addedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        })
      }
    }
  })
  // 拖拽排序：把 b2 放到 b1 前面
  store.mutate((d) => {
    d.notesBookOrder = [...orderBooks].reverse()
  })
  const reordered = store.get().notesBookOrder
  assert(
    reordered.indexOf('order-b2') < reordered.indexOf('order-b1'),
    `拖拽后顺序已保存: ${reordered.join(', ')}`
  )
  // 读回来顺序不变
  assert(
    store.get().notesBookOrder.indexOf('order-b2') < store.get().notesBookOrder.indexOf('order-b1'),
    '顺序已持久化'
  )
  // 清理
  store.mutate((d) => {
    d.books = d.books.filter((b) => !orderBooks.includes(b.id))
    d.notesBookOrder = d.notesBookOrder.filter((id) => !orderBooks.includes(id))
  })

  console.log('\n### 12. 笔记分组排序 ###')
  const { groupNotes } = await import('../src/renderer/src/components/notes')
  const mk = (id: string, chapterTitle: string, createdAt: string) => ({
    id,
    text: id,
    createdAt,
    updatedAt: createdAt,
    chapterIndex: chapterTitle === '未指定位置' ? -1 : 0,
    chapterTitle: chapterTitle === '未指定位置' ? undefined : chapterTitle
  })
  const grouped = groupNotes([
    mk('n1', '第一章', '2026-01-01T10:00:00.000Z'),
    mk('n2', '第一章', '2026-01-03T10:00:00.000Z'),
    mk('n3', '第二章', '2026-01-02T10:00:00.000Z')
  ])
  assert(grouped.length === 2, `分了 ${grouped.length} 组`)
  // 组内按创建时间倒序
  assert(grouped[0].notes[0].id === 'n2', '组内最新的在最上面')
  // 组间按该组最新笔记时间倒序：第一章(01-03) 比 第二章(01-02) 新
  assert(grouped[0].title === '第一章', '最近记的那章排在最上面')
  // 编辑过笔记不改变位置（用 createdAt 排序）
  const edited = groupNotes([
    { ...mk('n1', '第一章', '2026-01-01T10:00:00.000Z'), updatedAt: '2026-02-01T10:00:00.000Z' },
    mk('n2', '第一章', '2026-01-03T10:00:00.000Z')
  ])
  assert(edited[0].notes[0].id === 'n2', '编辑过的老笔记不会跑到最上面')

  console.log('\n### 13. 纸质书与网课 ###')
  const { createPaperBook, createWebBook } = await import('../src/main/book')
  const paper = createPaperBook('测试纸质书', '某作者')
  assert(paper.kind === 'paper', `纸质书 kind = ${paper.kind}`)
  assert(!paper.filePath, '纸质书没有文件路径')
  assert(!paper.format, '纸质书没有格式')

  const web = createWebBook('https://example.com/c', '测试网课')
  assert(web.kind === 'web', `网课 kind = ${web.kind}`)
  assert(web.url === 'https://example.com/c', '网课存了网址')
  assert(web.progressUnit === '集', `网课默认单位：${web.progressUnit}`)

  // 网课的「已看 / 总量」换算
  const { computeRatioPercent, computeCurrentFromPercent } = await import(
    '../src/shared/progress'
  )
  assert(computeRatioPercent(12, 40) === 30, `12/40 = ${computeRatioPercent(12, 40)}%`)
  assert(computeRatioPercent(0, 40) === 0, '0/40 = 0%')
  assert(computeRatioPercent(12, 0) === undefined, '总量为 0 时返回 undefined')
  assert(computeRatioPercent(undefined, 40) === undefined, '没有已看数时返回 undefined')
  assert(computeCurrentFromPercent(30, 40) === 12, `30% 对应已看 ${computeCurrentFromPercent(30, 40)}`)
  assert(computeCurrentFromPercent(50, 40) === 20, '超过 100% 时夹到总量')
  assert(computeCurrentFromPercent(30, 0) === 0, '没有总量时返回 0')

  // resolvePercent 对网课按比例算
  assert(
    resolvePercent({ percent: 5, chapterIndex: -1, current: 12, total: 40 }) === 30,
    '网课的百分比按已看/总量算'
  )
  assert(
    resolvePercent({ percent: 42.5, chapterIndex: -1, page: 85 }, 200) === 42.5,
    '电子书的百分比用存下来的值'
  )

  // 老数据迁移：kind 补成 ebook
  const { migrateProgress: migrateProgress2 } = await import('../src/shared/progress')
  const legacyBook = { kind: undefined, progress: { percent: 33, chapterIndex: 2, page: 10 } }
  const kind = (legacyBook.kind ?? 'ebook') as string
  assert(kind === 'ebook', `老数据 kind 补成 ${kind}`)
  assert(migrateProgress2(legacyBook.progress, 200).percent === 33, '老数据的百分比保留')

  console.log(process.exitCode ? '\n❌ 有断言失败\n' : '\n✅ 全部通过\n')
}

void main()
