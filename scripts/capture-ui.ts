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

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

app.whenReady().then(async () => {
  registerIpc()

  const win = new BrowserWindow({
    width: 1280,
    height: 1400,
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
  const js = <T>(code: string): Promise<T> =>
    win.webContents.executeJavaScript(code) as Promise<T>
  // 打印渲染层报错，方便定位
  win.webContents.on('console-message', (_e, level, message, line, sourceId) => {
    if (level >= 2) console.log(`  [渲染层${level}] ${message} (${sourceId}:${line})`)
  })
  // 等渲染层拿到数据并画完
  await new Promise((r) => setTimeout(r, 2500))

  // 点开第一本书的详情面板，再截一张
  const clicked = await win.webContents.executeJavaScript(
    `(() => { const el = document.querySelector('.book-card'); if (!el) return 'no-card'; el.click(); return 'clicked'; })()`
  )
  console.log('  点击结果:', clicked)
  await new Promise((r) => setTimeout(r, 800))
  const hasPanel = await win.webContents.executeJavaScript(
    `(() => {
      const p = document.querySelector('.detail-panel');
      if (!p) return { exists: false };
      const r = p.getBoundingClientRect();
      return { exists: true, w: r.width, h: r.height, text: p.innerText.slice(0, 120) };
    })()`
  )
  console.log('  详情面板:', JSON.stringify(hasPanel))

  const image = await win.webContents.capturePage()
  writeFileSync(outPath, image.toPNG())
  console.log('已保存截图:', outPath, existsSync(outPath) ? 'OK' : 'FAIL')

  // 额外截一张详情面板的特写，方便检查内部排版
  const panelRect = await win.webContents.executeJavaScript(
    `(() => {
      const p = document.querySelector('.detail-panel');
      if (!p) return null;
      const r = p.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
    })()`
  )
  if (panelRect) {
    const panelImage = await win.webContents.capturePage(panelRect)
    const panelPath = outPath.replace(/\.png$/, '-panel.png')
    writeFileSync(panelPath, panelImage.toPNG())
    console.log('已保存详情面板截图:', panelPath)
  }

  console.log('  [步骤] 进入编辑模式')
  await js(`(() => {
    const b = [...document.querySelectorAll('.detail-buttons button')].find(x => x.textContent.includes('编辑进度'));
    b?.click();
    return true;
  })()`)
  await wait(600)
  // 把进度编辑器滚到可见位置
  await js(`(() => {
    const p = document.querySelector('.progress-editor');
    const sc = document.querySelector('.detail-scroll');
    if (!p || !sc) return 'miss';
    const pr = p.getBoundingClientRect();
    const sr = sc.getBoundingClientRect();
    sc.scrollTop += (pr.top - sr.top) - 60;
    return 'ok';
  })()`)
  await wait(400)
  // 编辑态下的详情面板特写
  const editorPanelRect = await js<any>(`
    (() => {
      const p = document.querySelector('.detail-panel');
      const r = p.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
    })()
  `)
  if (editorPanelRect) {
    const img = await win.webContents.capturePage(editorPanelRect)
    const p = outPath.replace(/\.png$/, '-editor-panel.png')
    writeFileSync(p, img.toPNG())
    console.log('已保存编辑态面板截图:', p)
  }
  console.log('  [步骤] 截编辑态整图')
  const editorShot = await win.webContents.capturePage()
  console.log('  [步骤] 写入文件')
  const editorPath = outPath.replace(/\.png$/, '-editor.png')
  writeFileSync(editorPath, editorShot.toPNG())
  console.log('已保存编辑态截图:', editorPath)

  // 滚到笔记区块再截一张
  const scrollRes = await win.webContents.executeJavaScript(
    `(() => {
      const n = document.querySelector('.note-add');
      if (!n) return 'no-note-add';
      const sc = document.querySelector('.detail-scroll');
      if (!sc) return 'no-scroll';
      const nr = n.getBoundingClientRect();
      const sr = sc.getBoundingClientRect();
      sc.scrollTop += (nr.top - sr.top) - 140;
      return 'scrolled to ' + sc.scrollTop;
    })()`
  )
  console.log('  滚动:', scrollRes)
  await new Promise((r) => setTimeout(r, 500))

  // 位置输入区（一直可见），滚到它再截一张
  const locExists = await js<string>(`
    (() => {
      const n = document.querySelector('.note-loc-inline');
      if (!n) return 'no-editor';
      const r = n.getBoundingClientRect();
      const sc = document.querySelector('.detail-scroll');
      const sr = sc.getBoundingClientRect();
      sc.scrollTop += (r.top - sr.top) - 120;
      return 'editor at top=' + Math.round(r.top);
    })()
  `)
  console.log('  位置输入区:', locExists)
  await wait(400)
  const locShot = await win.webContents.capturePage()
  const locPath = outPath.replace(/\.png$/, '-noteloc.png')
  writeFileSync(locPath, locShot.toPNG())
  console.log('已保存位置输入区截图:', locPath)

  if (panelRect) {
    // 重新取一次 rect，滚动后可能变了
    const rect2 = await win.webContents.executeJavaScript(
      `(() => {
        const p = document.querySelector('.detail-panel');
        const r = p.getBoundingClientRect();
        return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
      })()`
    )
    const notesImage = await win.webContents.capturePage(rect2)
    const notesPath = outPath.replace(/\.png$/, '-notes.png')
    writeFileSync(notesPath, notesImage.toPNG())
    console.log('已保存笔记区截图:', notesPath)
  }

  // ---- 笔记汇总大页面 ----
  // 先给书加几条不同章节的笔记，好看效果
  await js(`(async () => {
    const api = window.api;
    const books = await api.books.list();
    const b = books.books[0];
    await api.notes.add(b.id, '「所有伟大的作品都是这样：它们不是被写出来的，而是从作者心里生长出来的。」读到这句时停了很久。', { chapterIndex: 0 });
    await api.notes.add(b.id, '第三章讲形体的张力很精彩，作者用大量案例说明抽象和具象的关系。', { chapterIndex: 1 });
    await api.notes.add(b.id, '这里提出的三个问题，和第一章的观点正好呼应。', { chapterIndex: 1 });
    await api.notes.add(b.id, '作者在这一节讨论了节奏与呼吸的关系，例子选得很巧妙。', { customChapter: '第四章 节奏与呼吸' });
    await api.notes.add(b.id, '结尾这句收得很漂亮，值得抄下来。', { chapterIndex: 2 });
    return true;
  })()`)
  await wait(1200)

  // ---- 笔记贴图 ----
  // 造两张纯色 PNG，通过 IPC 存进缓存，模拟粘贴的图片
  await js(`(async () => {
    const api = window.api;
    const mk = (rgb) => {
      const c = document.createElement('canvas');
      c.width = 320; c.height = 200;
      const ctx = c.getContext('2d');
      const g = ctx.createLinearGradient(0, 0, 320, 200);
      g.addColorStop(0, rgb[0]); g.addColorStop(1, rgb[1]);
      ctx.fillStyle = g; ctx.fillRect(0, 0, 320, 200);
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText(rgb[2], 26, 112);
      return c.toDataURL('image/png');
    };
    const p1 = await api.notes.saveImage(mk(['#2b6cb0', '#63b3ed', '设计手稿']));
    const p2 = await api.notes.saveImage(mk(['#975a16', '#f6ad55', '配色参考']));
    const books = await api.books.list();
    const b = books.books[0];
    await api.notes.add(b.id, '这几页的设计稿值得反复看。', { chapterIndex: 1 }, [p1, p2]);
    return true;
  })()`)
  await wait(1500)
  await js(`window.location.reload(); true`)
  await wait(2500)
  // 刷新后要重新打开书籍详情
  await js(`(() => {
    const c = document.querySelector('.book-card');
    c?.click();
    return true;
  })()`)
  await wait(900)
  await js(`(async () => {
    const api = window.api;
    const books = await api.books.list();
    const b = books.books[0];
    const ids = books.books[0].notes.filter(n => n.chapterTitle === '第二章').map(n => n.id).reverse();
    if (ids.length) await api.notes.reorder(b.id, ids);
    return true;
  })()`)
  await wait(1200)

  await js(`(() => {
    const b = [...document.querySelectorAll('.section-title-action')].find(x => x.textContent.includes('汇总查看'));
    b?.click();
    return true;
  })()`)
  await wait(1200)
  const summaryShot = await win.webContents.capturePage()
  const summaryPath = outPath.replace(/\.png$/, '-summary.png')
  writeFileSync(summaryPath, summaryShot.toPNG())
  console.log('已保存笔记汇总页截图:', summaryPath)

  // 关闭汇总页，改一下进度，截「保存/取消」提示条
  await js(`document.querySelector('.notes-header .btn-icon').click(); true`)
  await wait(600)
  await js(`
    (() => {
      const input = [...document.querySelectorAll('.field')]
        .find(f => f.textContent.includes('当前章节'))?.querySelector('input.input-block');
      if (!input) return false;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, '第四章 节奏与呼吸');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `)
  await wait(500)
  await js(`
    (() => {
      const n = document.querySelector('.dirty-bar');
      const sc = document.querySelector('.detail-scroll');
      if (!n || !sc) return 'miss';
      const r = n.getBoundingClientRect();
      const sr = sc.getBoundingClientRect();
      sc.scrollTop += (r.top - sr.top) - 300;
      return 'ok';
    })()
  `)
  await wait(400)
  const dirtyShot = await win.webContents.capturePage()
  const dirtyPath = outPath.replace(/\.png$/, '-dirty.png')
  writeFileSync(dirtyPath, dirtyShot.toPNG())
  console.log('已保存未保存提示截图:', dirtyPath)

  app.quit()
})
