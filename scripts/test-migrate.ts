/**
 * 迁移验证（开发用）：
 * 把一份 v1 的老数据放进临时 userData，跑一遍 store 的加载 + 写回，
 * 确认 percentMode / notes 被正确补齐，且原有数据不丢。
 */
import { readFileSync } from 'fs'
import { app } from 'electron'

// 用临时目录，避免动到真实书架
app.setPath('userData', process.argv[2] ?? '/tmp/rp-migrate-test')

async function main(): Promise<void> {
  const { store } = await import('../src/main/store')
  const data = store.get()

  console.log('迁移后 version:', data.version)
  console.log('书籍数:', data.books.length)
  console.log('标签:', data.tags.map((t) => t.name).join('、'))

  for (const b of data.books) {
    const p = b.progress
    console.log(`\n《${b.meta.title.slice(0, 24)}》`)
    console.log(`  percent=${p.percent} mode=${p.percentMode} chapter=${p.chapterTitle ?? '—'}`)
    console.log(`  notes=${Array.isArray(b.notes) ? b.notes.length : 'MISSING'} tagIds=${b.tagIds.length}`)
  }

  // 再写一次，确认幂等
  store.mutate((d) => {
    d.version = d.version
  })
  const again = store.get()
  console.log('\n二次加载 version:', again.version, '书籍数:', again.books.length)
}

void main()
