/**
 * UI 截图工具（开发用）：
 * 启动一个真实的 Electron 窗口，加载渲染层，注入数据后截图。
 *
 * 用法：
 *   npx esbuild scripts/capture-ui.ts --bundle --platform=node --format=cjs \
 *     --target=node20 --outfile=scripts/.tmp-capture.cjs --external:electron \
 *     --external:pdfjs-dist
 *   npx electron scripts/.tmp-capture.cjs <输出png> [书籍文件...]
 */
import { app, BrowserWindow } from 'electron'
import { join } from 'path'
import { writeFileSync, existsSync } from 'fs'
import { registerIpc } from '../src/main/ipc'

const outPath = process.argv[2] ?? '/tmp/ui.png'
const bookFiles = process.argv.slice(3)

app.whenReady().then(async () => {
  registerIpc()

  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    show: true,
    title: '阅读进度记录',
    titleBarStyle: 'hiddenInset',
    backgroundColor: '#1c1c1e',
    webPreferences: {
      preload: join(__dirname, '../out/preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  // 注入测试数据
  if (bookFiles.length > 0) {
    const { parseBook } = await import('../src/main/parser/index')
    const { createBook } = await import('../src/main/book')
    const { store } = await import('../src/main/store')
    const { saveCover } = await import('../src/main/covers')

    for (const file of bookFiles) {
      const parsed = await parseBook(file)
      const book = createBook(file, parsed)
      if (book.cover?.startsWith('data:')) book.cover = saveCover(file, book.cover)
      store.mutate((d) => {
        d.books.push(book)
      })
    }
    store.mutate((d) => {
      const colors = ['#0a84ff', '#bf5af2', '#30d158', '#ff9f0a']
      const names = ['文学', '设计', '在读', '经典']
      names.forEach((name, i) => {
        d.tags.push({ id: `cap-${name}`, name, color: colors[i % colors.length] })
      })
      d.books.forEach((b, i) => {
        b.progress.percent = [0, 23.5, 68, 100][i % 4]
        b.status = (['reading', 'reading', 'finished', 'want'] as const)[i % 4]
        b.progress.chapterIndex = Math.min(1, b.meta.chapters.length - 1)
        b.progress.chapterTitle = b.meta.chapters[b.progress.chapterIndex]?.title
        b.progress.lastReadAt = new Date().toISOString()
        b.tagIds = i % 2 === 0 ? [`cap-${names[i % names.length]}`] : []
      })
    })
  }

  await win.loadFile(join(__dirname, '../out/renderer/index.html'))
  // 等渲染层拿到数据并画完
  await new Promise((r) => setTimeout(r, 2500))

  // 点开第一本书的详情面板，再截一张
  await win.webContents.executeJavaScript(
    `document.querySelector('.book-card')?.click(); true`
  )
  await new Promise((r) => setTimeout(r, 800))

  const image = await win.webContents.capturePage()
  writeFileSync(outPath, image.toPNG())
  console.log('已保存截图:', outPath, existsSync(outPath) ? 'OK' : 'FAIL')

  app.quit()
})
