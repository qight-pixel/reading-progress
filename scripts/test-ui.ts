/**
 * UI 交互测试（开发用）：
 * 启动真实 Electron 窗口，模拟点击，验证：
 *  1. 自填章节能保存并显示
 *  2. 自动模式下百分比随页码变化，手动模式能覆盖
 *  3. 笔记能添加 / 编辑 / 删除
 *  4. 标签能删除，且书籍上的关联被清掉
 */
import { app, BrowserWindow } from 'electron'
import { join } from 'path'
import { writeFileSync, mkdtempSync, readFileSync } from 'fs'
import { tmpdir } from 'os'
import { registerIpc } from '../src/main/ipc'

// 用临时目录隔离测试数据，避免污染真实书架
app.setPath('userData', mkdtempSync(join(tmpdir(), 'rp-ui-test-')))

let failures = 0
function assert(cond: boolean, msg: string): void {
  if (!cond) {
    console.error('  ✗ 断言失败:', msg)
    failures++
  } else {
    console.log('  ✓', msg)
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

app.whenReady().then(async () => {
  registerIpc()

  const win = new BrowserWindow({
    width: 1280,
    height: 1000,
    show: true,
    backgroundColor: '#1c1c1e',
    webPreferences: {
      preload: join(__dirname, '../out/preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  // 造一本假书（带 100 页、3 个章节），避免依赖真实文件
  const { store } = await import('../src/main/store')
  const { saveCover } = await import('../src/main/covers')
  const now = new Date().toISOString()

  // 给第一本书造一张真的封面图。
  // 之前测试里的书都没有封面，封面相关的 bug 根本测不出来
  // （渲染层拿不到封面时走的是占位符分支，不走 <img> 分支）。
  const { createCanvas } = await import('@napi-rs/canvas')
  const canvas = createCanvas(300, 400)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#2c5aa0'
  ctx.fillRect(0, 0, 300, 400)
  ctx.fillStyle = '#ffffff'
  ctx.font = 'bold 40px sans-serif'
  ctx.fillText('测试封面', 60, 200)
  const testCoverDataUrl = `data:image/png;base64,${canvas.toBuffer('image/png').toString('base64')}`
  const testCoverPath = await saveCover('/tmp/fake.pdf', testCoverDataUrl)

  store.mutate((d) => {
    d.books.push({
      id: 'ui-test-book',
      kind: 'ebook',
      filePath: '/tmp/fake.pdf',
      format: 'pdf',
      cover: testCoverPath,
      meta: {
        title: '测试之书',
        author: '测试作者',
        totalPages: 100,
        chapters: [
          { title: '第一章', page: 1 },
          { title: '第二章', page: 40 },
          { title: '第三章', page: 80 }
        ]
      },
      progress: {
        percent: 0,
        chapterIndex: -1,
        page: 1
      },
      status: 'reading',
      tagIds: [],
      notes: [],
      addedAt: now,
      updatedAt: now
    })
    d.tags.push({ id: 'ui-tag-1', name: '待删标签', color: '#ff453a' })
    d.tags.push({ id: 'ui-tag-2', name: '文学', color: '#0a84ff' })
    d.tags.push({ id: 'ui-tag-3', name: '设计', color: '#30d158' })
    d.tagOrder = ['ui-tag-1', 'ui-tag-2', 'ui-tag-3']
    d.books[0].tagIds = ['ui-tag-1']

    // 再造第二本书，用来测汇总页左侧的拖拽排序
    d.books.push({
      id: 'ui-test-book-2',
      kind: 'ebook',
      filePath: '/tmp/fake2.pdf',
      format: 'pdf',
      meta: {
        title: '第二本书',
        author: '另一个作者',
        totalPages: 50,
        chapters: [{ title: '第一章', page: 1 }]
      },
      progress: { percent: 10, chapterIndex: -1, page: 1 },
      status: 'reading',
      tagIds: [],
      notes: [],
      addedAt: now,
      updatedAt: now
    })
    d.notesBookOrder = ['ui-test-book', 'ui-test-book-2']

    // 纸质书：没有文件，只记页码
    d.books.push({
      id: 'ui-test-paper',
      kind: 'paper',
      meta: { title: '纸质测试书', author: '纸书作者', chapters: [] },
      progress: { percent: 0, chapterIndex: -1, page: 1 },
      status: 'reading',
      tagIds: [],
      notes: [],
      addedAt: now,
      updatedAt: now
    })

    // TXT：纯文本，标题取文件名，没有章节也没有封面
    d.books.push({
      id: 'ui-test-txt',
      kind: 'ebook',
      filePath: '/tmp/fake.txt',
      format: 'txt',
      meta: { title: 'TXT测试书', author: '', chapters: [] },
      progress: { percent: 0, chapterIndex: -1 },
      status: 'reading',
      tagIds: [],
      notes: [],
      addedAt: now,
      updatedAt: now
    })

    // 网课：记「已看 / 总量」，单位自己定
    d.books.push({
      id: 'ui-test-web',
      kind: 'web',
      url: 'https://example.com/course',
      progressUnit: '集',
      meta: { title: '网课测试', author: '', chapters: [] },
      progress: { percent: 0, chapterIndex: -1, page: undefined, current: 12, total: 40 },
      status: 'reading',
      tagIds: [],
      notes: [],
      addedAt: now,
      updatedAt: now
    })
  })

  await win.loadFile(join(__dirname, '../out/renderer/index.html'))
  await wait(2000)

  const js = <T>(code: string): Promise<T> =>
    win.webContents.executeJavaScript(code) as Promise<T>

  /**
   * 关闭详情面板。
   * 有未保存内容时会弹确认框，测试里统一选「放弃改动」，
   * 保证后续步骤是在干净状态下进行的。
   */
  const closeDetail = async (discard = true) => {
    await js(`document.querySelector('.detail-header button')?.click(); true`)
    await wait(500)
    // 如果弹了未保存提醒，处理掉
    const hasModal = await js<boolean>(`!!document.querySelector('.unsaved-modal')`)
    if (hasModal) {
      const label = discard ? '放弃改动' : '保存并关闭'
      await js(`
        (() => {
          const b = [...document.querySelectorAll('.unsaved-modal button')]
            .find(x => x.textContent.includes('${label}'));
          b?.click();
          return true;
        })()
      `)
      await wait(800)
    }
  }

  // 打开详情
  await js(`document.querySelector('.book-card').click(); true`)
  await wait(600)
  assert(await js(`!!document.querySelector('.detail-panel')`), '详情面板已打开')

  // ---- 进度一直可编辑，改动后才出现保存/取消 ----
  const noEditBtn = await js<boolean>(`
    [...document.querySelectorAll('.detail-buttons button')].some(x => x.textContent.includes('编辑进度'))
  `)
  assert(!noEditBtn, '没有「编辑进度」按钮了，一开始就能改')
  const noDirtyBarAtStart = await js<boolean>(`!!document.querySelector('.dirty-bar')`)
  assert(!noDirtyBarAtStart, '没有改动时不显示保存/取消')

  // ---- 1. 自填章节 ----
  await js(`
    (() => {
      const input = [...document.querySelectorAll('.field')].find(f => f.textContent.includes('自填章节') || f.textContent.includes('当前章节'))?.querySelector('input.input-block');
      if (!input) return false;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, '第三章 造形的要素');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `)
  await wait(300)
  // 改了内容才出现保存/取消
  const dirtyBarShown = await js<boolean>(`!!document.querySelector('.dirty-bar')`)
  assert(dirtyBarShown, '改动后出现了「保存 / 取消」')
  const dirtyHint = await js<string>(`document.querySelector('.dirty-hint')?.innerText ?? ''`)
  assert(dirtyHint.includes('未保存'), `提示语: ${dirtyHint}`)

  await js(`
    (() => {
      const b = [...document.querySelectorAll('.detail-buttons button')].find(x => x.textContent.includes('保存'));
      b?.click();
      return true;
    })()
  `)
  await wait(800)
  const dirtyGoneAfterSave = await js<boolean>(`!!document.querySelector('.dirty-bar')`)
  assert(!dirtyGoneAfterSave, '保存后「保存 / 取消」消失了')

  const saved = store.get().books[0]
  assert(saved.progress.customChapter === '第三章 造形的要素', `自填章节已保存: ${saved.progress.customChapter}`)
  assert(saved.progress.chapterTitle === '第三章 造形的要素', '章节标题快照同步为自填章节')
  const displayed = await js<string>(`document.querySelector('.detail-submeta').innerText`)
  assert(displayed.includes('第三章 造形的要素'), `详情页显示了自填章节: ${displayed}`)
  const cardChapter = await js<string>(`document.querySelector('.chapter-label')?.innerText ?? ''`)
  assert(cardChapter.includes('第三章 造形的要素'), `卡片上显示了自填章节: ${cardChapter}`)

  // ---- 2. 进度百分比与页码双向联动 ----
  const noModeSwitch = await js<boolean>(`
    ![...document.querySelectorAll('.mode-btn')].find(x => x.textContent.includes('自动') || x.textContent.includes('手动'))
  `)
  assert(noModeSwitch, '没有「自动 / 手动」切换了，合并成一个块')
  const sliderEnabled = await js<boolean>(`!document.querySelector('.percent-row input[type=range]').disabled`)
  assert(sliderEnabled, '进度条一直可以拖动')

  // 改页码为 30 -> 百分比自动跟随
  await js(`
    (() => {
      const input = document.querySelector('.page-row input');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, '30');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `)
  await wait(300)
  const pctText = await js<string>(`document.querySelector('.percent-row input[type=number]').value`)
  assert(pctText === '30', `页码 30/100 自动推算为 ${pctText}%`)

  // 保存
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.detail-buttons button')].find(x => x.textContent.includes('保存'));
      b?.click();
      return true;
    })()
  `)
  await wait(800)
  assert(store.get().books[0].progress.percent === 30, `保存后百分比为 ${store.get().books[0].progress.percent}`)
  assert(store.get().books[0].progress.page === 30, '保存后页码为 30')

  // 改页码 -> 百分比自动跟随
  await js(`
    (() => {
      const input = document.querySelector('.page-row input');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, '75');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `)
  await wait(300)
  const pctText2 = await js<string>(`document.querySelector('.percent-row input[type=number]').value`)
  assert(pctText2 === '75', `页码改到 75，百分比自动跟随为 ${pctText2}%`)

  // ---- 3. 拖动进度条 -> 页码跟着换算 ----
  await js(`
    (() => {
      const input = document.querySelector('.percent-row input[type=number]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, '50');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `)
  await wait(300)
  const pageAfterPct = await js<string>(`document.querySelector('.page-row input').value`)
  assert(pageAfterPct === '50', `百分比 50% 对应页码 ${pageAfterPct}`)

  await js(`
    (() => {
      const input = document.querySelector('.percent-row input[type=number]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, '12.5');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `)
  await wait(300)
  const pageAfterPct2 = await js<string>(`document.querySelector('.page-row input').value`)
  assert(pageAfterPct2 === '13', `百分比 12.5% 对应页码 ${pageAfterPct2}（四舍五入）`)

  await js(`
    (() => {
      const b = [...document.querySelectorAll('.detail-buttons button')].find(x => x.textContent.includes('保存'));
      b?.click();
      return true;
    })()
  `)
  await wait(800)
  const manual = store.get().books[0].progress
  assert(manual.percent === 12.5, `保存了 ${manual.percent}%`)
  assert(manual.page === 13, `页码也保存了: ${manual.page}`)

  // ---- 4. 笔记 ----
  const noteAdded = await js<boolean>(`
    (() => {
      const ta = document.querySelector('.note-add textarea');
      if (!ta) return false;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, '这是一条读书笔记');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `)
  assert(noteAdded, '已输入笔记内容')
  await wait(200)
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.note-add button')].find(x => x.textContent.includes('添加笔记'));
      b?.click();
      return true;
    })()
  `)
  await wait(800)
  const notes = store.get().books[0].notes
  assert(notes.length === 1, `笔记已保存，共 ${notes.length} 条`)
  assert(notes[0]?.text === '这是一条读书笔记', `笔记内容: ${notes[0]?.text}`)
  const noteVisible = await js<string>(`document.querySelector('.note-text')?.innerText ?? ''`)
  assert(noteVisible.includes('这是一条读书笔记'), '笔记显示在界面上')
  const noteMeta = await js<string>(`document.querySelector('.note-meta')?.innerText ?? ''`)
  assert(!noteMeta.includes('页'), `笔记不再显示页码: ${noteMeta.replace(/\n/g, ' ')}`)

  // 删除笔记
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.note-actions button')].find(x => x.textContent.includes('删除'));
      b?.click();
      return true;
    })()
  `)
  await wait(800)
  assert(store.get().books[0].notes.length === 0, '笔记已删除')

  // ---- 5. 删除标签 ----
  const tagBefore = store.get().books[0].tagIds.length
  assert(tagBefore === 1, `书籍上挂着 ${tagBefore} 个标签`)
  const tagsBeforeDelete = store.get().tags.length
  // 侧边栏标签行的删除按钮
  const delClicked = await js<boolean>(`
    (() => {
      const b = document.querySelector('.filter-delete');
      if (!b) return false;
      b.click();
      return true;
    })()
  `)
  assert(delClicked, '点击了侧边栏的标签删除按钮')
  await wait(800)
  assert(
    store.get().tags.length === tagsBeforeDelete - 1,
    `标签已从全局删除，剩余 ${store.get().tags.length} 个`
  )
  assert(store.get().books[0].tagIds.length === 0, '书籍上的标签关联被同步清掉')

  // ---- 6. 标签管理弹窗里的删除 ----
  const tagsBeforeModal = store.get().tags.length
  await js(`document.querySelector('.filter-title-add').click(); true`) // 侧边栏的「管理」
  await wait(500)
  const hasModal = await js<boolean>(`!!document.querySelector('.modal')`)
  assert(hasModal, '标签管理弹窗已打开')

  // 在弹窗里新建一个标签
  await js(`
    (() => {
      const input = document.querySelector('.tag-create-row input');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, '弹窗标签');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `)
  await wait(200)
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.tag-create-row button')].find(x => x.textContent.includes('创建'));
      b?.click();
      return true;
    })()
  `)
  await wait(800)
  const modalTagCount = await js<number>(`document.querySelectorAll('.tag-manage-item').length`)
  assert(
    modalTagCount === tagsBeforeModal + 1,
    `弹窗里有 ${modalTagCount} 个标签（新增了 1 个）`
  )
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.tag-manage-item button')].find(x => x.textContent.includes('删除'));
      b?.click();
      return true;
    })()
  `)
  await wait(300)
  const hasConfirm = await js<boolean>(`!!document.querySelector('.tag-confirm')`)
  assert(hasConfirm, '删除前出现了二次确认')
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.tag-confirm button')].find(x => x.textContent.includes('确认删除'));
      b?.click();
      return true;
    })()
  `)
  await wait(800)
  assert(
    store.get().tags.length === tagsBeforeModal,
    `标签已删除，剩余 ${store.get().tags.length} 个`
  )

  // ---- 7. 标签拖拽排序 ----
  console.log('\n### 标签拖拽排序 ###')
  // 清空标签，重新造三个，避免前面测试留下的标签干扰
  await js(`
    (async () => {
      const ids = (await window.api.books.list()).tags.map(t => t.id);
      for (const id of ids) await window.api.tags.remove(id);
      return true;
    })()
  `)
  await wait(800)
  await js(`window.api.tags.create('标签A', '#0a84ff'); true`)
  await wait(400)
  await js(`window.api.tags.create('标签B', '#30d158'); true`)
  await wait(400)
  await js(`window.api.tags.create('标签C', '#ff9f0a'); true`)
  await wait(800)
  // 刷新页面让 App 拿到新标签
  await win.webContents.reload()
  await wait(2000)

  const before = await js<string[]>(`
    [...document.querySelectorAll('.tag-drag-list .filter-item span:nth-child(2)')].map(e => e.textContent)
  `)
  assert(before.length === 3, `侧边栏有 ${before.length} 个标签`)
  console.log('  拖拽前顺序:', before.join(' → '))

  // 模拟把第 1 个拖到第 3 个位置
  const reorderResult = await js<string>(`
    (() => {
      const rows = [...document.querySelectorAll('.tag-drag-list .filter-row')];
      if (rows.length < 3) return 'not-enough';
      const src = rows[0];
      const dst = rows[2];
      const dt = new DataTransfer();
      src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      dst.dispatchEvent(new DragEvent('dragover', { bubbles: true, dataTransfer: dt }));
      dst.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: dt }));
      src.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
      return 'dispatched';
    })()
  `)
  assert(reorderResult === 'dispatched', `已派发拖拽事件: ${reorderResult}`)
  await wait(1000)

  const after = await js<string[]>(`
    [...document.querySelectorAll('.tag-drag-list .filter-item span:nth-child(2)')].map(e => e.textContent)
  `)
  console.log('  拖拽后顺序:', after.join(' → '))
  assert(after.join() !== before.join(), '界面上的标签顺序发生了变化')
  const persisted = store.get().tagOrder
  console.log('  已保存顺序:', persisted.length, '个')
  assert(persisted.length === 3, `tagOrder 保存了 ${persisted.length} 个标签`)

  // 顺序应该和界面一致
  const uiOrder = after
  const savedNames = persisted.map((id) => store.get().tags.find((t) => t.id === id)?.name)
  assert(
    savedNames.join() === uiOrder.join(),
    `保存的顺序与界面一致: ${savedNames.join(' → ')}`
  )

  // ---- 8. 笔记位置独立于阅读进度 ----
  console.log('\n### 笔记位置独立于阅读进度 ###')
  await js(`document.querySelector('.book-card').click(); true`)
  await wait(600)

  // 加一条笔记，位置输入框应该一直可见（不用点「指定位置」）
  const locInputVisible = await js<boolean>(`
    (() => {
      const inp = document.querySelector('.note-add .note-loc-inline input');
      return !!inp;
    })()
  `)
  assert(locInputVisible, '位置输入框一直可见，不用点「指定位置」')
  const noLocToggle = await js<boolean>(`
    [...document.querySelectorAll('.note-add-actions button')].some(x => x.textContent.includes('指定位置'))
  `)
  assert(!noLocToggle, '没有「指定位置」按钮了')

  await js(`
    (() => {
      const ta = document.querySelector('.note-add textarea');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, '第二章的笔记');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `)
  await wait(200)
  // 选第二章
  await js(`
    (() => {
      const sel = document.querySelector('.note-add .note-loc-inline select');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
      setter.call(sel, '1');
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()
  `)
  await wait(300)
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.note-add-actions button')].find(x => x.textContent.includes('添加笔记'));
      b?.click();
      return true;
    })()
  `)
  await wait(900)

  const note = store.get().books[0].notes[0]
  assert(note.chapterTitle === '第二章', `笔记位置为: ${note.chapterTitle}`)
  assert(note.chapterIndex === 1, `笔记 chapterIndex: ${note.chapterIndex}`)

  // ---- 记住上次的位置：再记一条，位置应默认还是第二章 ----
  const remembered = store.get().books[0].lastNotePosition
  assert(remembered?.chapterIndex === 1, `记住了上次的位置: ${JSON.stringify(remembered)}`)
  const prefilled = await js<string>(`
    document.querySelector('.note-add .note-loc-inline select')?.value ?? ''
  `)
  assert(prefilled === '1', `下次写笔记时位置默认是上次的位置: ${prefilled}`)

  await js(`
    (() => {
      const ta = document.querySelector('.note-add textarea');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, '第二章的第二条笔记');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `)
  await wait(200)
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.note-add-actions button')].find(x => x.textContent.includes('添加笔记'));
      b?.click();
      return true;
    })()
  `)
  await wait(900)
  const note2 = store.get().books[0].notes[0]
  assert(note2.chapterTitle === '第二章', `第二条笔记也用了上次的位置: ${note2.chapterTitle}`)

  // 现在改阅读进度到第三章，笔记位置不应改变
  // 先清掉自填章节，否则自填会覆盖目录章节
  await js(`
    (() => {
      const input = [...document.querySelectorAll('.field')]
        .find(f => f.textContent.includes('当前章节'))?.querySelector('input.input-block');
      if (!input) return false;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, '');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `)
  await wait(200)
  await js(`
    (() => {
      const sel = [...document.querySelectorAll('.field select')].find(s => s.options.length > 1);
      const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
      setter.call(sel, '2');
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()
  `)
  await wait(200)
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.detail-buttons button')].find(x => x.textContent.includes('保存'));
      b?.click();
      return true;
    })()
  `)
  await wait(900)

  const afterProgress = store.get().books[0]
  assert(
    afterProgress.progress.chapterTitle === '第三章',
    `书籍进度已改到: ${afterProgress.progress.chapterTitle}`
  )
  assert(
    afterProgress.notes[0].chapterTitle === '第二章',
    `笔记位置没跟着变，仍是: ${afterProgress.notes[0].chapterTitle}`
  )

  // ---- 9. 笔记按章节分组（始终按章节分组，没有「按时间」视图） ----
  const hasViewSwitch = await js<boolean>(`!!document.querySelector('.note-view-switch')`)
  assert(!hasViewSwitch, '没有「按时间/按章节」切换了，永远按章节分组')
  const groups = await js<string[]>(`
    [...document.querySelectorAll('.note-group-title')].map(e => e.textContent)
  `)
  console.log('  笔记分组:', groups.join(' | '))
  assert(groups.length >= 1, `有 ${groups.length} 个分组`)
  assert(
    groups.some((g) => g.includes('第二章')),
    '笔记归到了「第二章」分组'
  )

  // 位置输入里没有页码输入框了
  const pageInputs = await js<number>(`
    document.querySelectorAll('.note-loc-inline input[type=number]').length
  `)
  assert(pageInputs === 0, `位置输入里没有页码输入框（找到 ${pageInputs} 个）`)

  // 位置输入有文字标签说明用途
  const locLabels = await js<string[]>(`
    [...document.querySelectorAll('.note-add .note-loc-label')].map(e => e.textContent)
  `)
  console.log('  位置标签:', locLabels.join(' | '))
  assert(
    locLabels.some((l) => l.includes('自填位置')),
    '自填位置输入框有文字说明'
  )
  assert(
    locLabels.some((l) => l.includes('目录章节')),
    '目录章节下拉框有文字说明'
  )
  const locTip = await js<string>(`document.querySelector('.note-loc-tip')?.innerText ?? ''`)
  assert(locTip.length > 0, `有补充说明: ${locTip}`)

  // ---- 9b. 进度区块在状态区块上面 ----
  const sectionOrder = await js<string[]>(`
    [...document.querySelectorAll('.detail-scroll > .section > .section-title')]
      .map(e => e.textContent.replace(/\\d+\\s*条/, '').trim())
  `)
  console.log('  详情页区块顺序:', sectionOrder.join(' -> '))
  const progressIdx = sectionOrder.findIndex((t) => t.includes('进度'))
  const statusIdx = sectionOrder.findIndex((t) => t === '状态')
  assert(progressIdx >= 0, '有进度区块')
  assert(statusIdx >= 0, '有状态区块')
  assert(progressIdx < statusIdx, `进度在状态前面（${progressIdx} < ${statusIdx}）`)

  // ---- 9b2. 网址条目的详情里网址只出现一次 ----
  // （在打开网址条目的那节里检查，这里先跳过）

  // ---- 9c. 笔记排序：章节分组按最新笔记时间倒序，组内按创建时间倒序 ----
  const noteOrder = await js<any[]>(`
    [...document.querySelectorAll('.note-group')].map(g => ({
      title: g.querySelector('.note-group-title')?.textContent ?? '',
      times: [...g.querySelectorAll('.note-meta span:first-child')].map(s => s.textContent)
    }))
  `)
  console.log('  笔记分组:', JSON.stringify(noteOrder))
  // 组内时间要倒序（最新的在最上面）
  for (const g of noteOrder) {
    const times = (g.times ?? []) as string[]
    for (let i = 1; i < times.length; i++) {
      assert(
        times[i - 1] >= times[i],
        `组「${g.title}」内时间倒序: ${times.join(' >= ')}`
      )
    }
  }

  // ---- 10. 笔记汇总大页面 ----
  console.log('\n### 笔记汇总大页面 ###')

  // ---- 9d. 章节组内拖拽排序（默认还是时间排序） ----
  console.log('\n### 章节组内拖拽排序 ###')
  const beforeDrag = await js<string[]>(`
    (() => {
      const g = [...document.querySelectorAll('.note-group')].find(x => x.textContent.includes('第二章'));
      return g ? [...g.querySelectorAll('.note-text')].map(e => e.textContent) : [];
    })()
  `)
  console.log('  拖拽前:', beforeDrag.map(t => t.slice(0, 8)).join(' | '))
  assert(beforeDrag.length >= 2, `「第二章」组里有 ${beforeDrag.length} 条笔记`)

  const hasNoteHandles = await js<number>(`
    document.querySelectorAll('.note-drag-handle').length
  `)
  assert(hasNoteHandles > 0, `笔记上有 ${hasNoteHandles} 个拖拽手柄`)

  // 拖第一条到第二条的位置
  await js(`
    (() => {
      const g = [...document.querySelectorAll('.note-group')].find(x => x.textContent.includes('第二章'));
      const rows = [...g.querySelectorAll('.note-row')];
      if (rows.length < 2) return 'not-enough';
      const dt = new DataTransfer();
      rows[0].dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      rows[1].dispatchEvent(new DragEvent('dragover', { bubbles: true, dataTransfer: dt, cancelable: true }));
      rows[1].dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: dt, cancelable: true }));
      rows[0].dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
      return 'dispatched';
    })()
  `)
  await wait(1000)

  const afterDrag = await js<string[]>(`
    (() => {
      const g = [...document.querySelectorAll('.note-group')].find(x => x.textContent.includes('第二章'));
      return g ? [...g.querySelectorAll('.note-text')].map(e => e.textContent) : [];
    })()
  `)
  console.log('  拖拽后:', afterDrag.map(t => t.slice(0, 8)).join(' | '))
  assert(afterDrag.join() !== beforeDrag.join(), '组内顺序发生了变化')
  // 拖过的笔记带上了 sortOrder
  const withOrder = store.get().books[0].notes.filter((n: any) => n.sortOrder !== undefined)
  assert(withOrder.length >= 2, `${withOrder.length} 条笔记记住了手动顺序`)

  // ---- 9e. 笔记贴图 ----
  console.log('\n### 笔记贴图 ###')
  const imgSaved = await js<string>(`
    (async () => {
      const c = document.createElement('canvas');
      c.width = 120; c.height = 80;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#0a84ff'; ctx.fillRect(0, 0, 120, 80);
      ctx.fillStyle = '#fff'; ctx.font = '16px sans-serif'; ctx.fillText('测试图', 30, 46);
      const p = await window.api.notes.saveImage(c.toDataURL('image/png'));
      return p;
    })()
  `)
  // 图片存的是相对 userData 的路径（不是绝对路径，这样数据目录整个拷走也能用）
  assert(imgSaved.startsWith('note-images/'), `图片存到缓存: ${imgSaved}`)
  assert(!imgSaved.includes('/Users/'), `图片路径不含绝对路径: ${imgSaved}`)

  // 加一条带图的笔记
  await js(`
    (async () => {
      const api = window.api;
      const books = await api.books.list();
      const b = books.books[0];
      const c = document.createElement('canvas');
      c.width = 120; c.height = 80;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#30d158'; ctx.fillRect(0, 0, 120, 80);
      const p = await api.notes.saveImage(c.toDataURL('image/png'));
      await api.notes.add(b.id, '这是一条带图片的笔记', { chapterIndex: 0 }, [p]);
      return true;
    })()
  `)
  await wait(1500)
  await js(`window.location.reload(); true`)
  await wait(2500)
  await js(`document.querySelector('.book-card')?.click(); true`)
  await wait(900)

  const imgCount = await js<number>(`document.querySelectorAll('.note-image img').length`)
  assert(imgCount > 0, `笔记里显示了 ${imgCount} 张图片`)
  const imgSrc = await js<string>(`document.querySelector('.note-image img')?.src ?? ''`)
  assert(imgSrc.startsWith('data:image/'), '图片能正常渲染')
  const hasAddImgBtn = await js<boolean>(`
    [...document.querySelectorAll('.note-add button')].some(x => x.textContent.includes('添加图片'))
  `)
  assert(hasAddImgBtn, '输入区有「添加图片」按钮')

  // 数据文件里不能有 data URL（存盘的是缓存路径，不是 base64）
  const rawData = readFileSync(
    join(app.getPath('userData'), 'data', 'library.json'),
    'utf-8'
  )
  assert(!rawData.includes('data:image'), '数据文件里没有 data URL')
  assert(rawData.includes('"images"'), '数据文件里有 images 字段')
  assert(rawData.includes('note-images/'), '图片存的是相对路径（可跨机器搬迁）')

  // ---- 封面完整性 ----
  // 踩过的坑：读不到缓存时把存储用的相对路径（covers/xxx.img）
  // 塞回了渲染层，<img> 解析成 file:///.../out/renderer/covers/xxx.img
  // 直接 404，露出黑色底，看起来像"封面坏了"。
  console.log('\n### 封面完整性 ###')
  const coverIssues = await js<string[]>(`
    (async () => {
      const api = window.api;
      const data = await api.books.list();
      const bad = [];
      for (const b of data.books) {
        if (!b.cover) continue;
        // 渲染层拿到的必须是 data URL，不能是存储路径
        if (!b.cover.startsWith('data:image/')) {
          bad.push(b.meta.title + ': 不是 data URL (' + b.cover.slice(0, 30) + ')');
          continue;
        }
        // 校验图片真的能解码
        const img = new Image();
        const ok = await new Promise((resolve) => {
          img.onload = () => resolve(img.naturalWidth > 0);
          img.onerror = () => resolve(false);
          img.src = b.cover;
        });
        if (!ok) bad.push(b.meta.title + ': 图片解码失败');
      }
      return bad;
    })()
  `)
  assert(
    coverIssues.length === 0,
    `所有封面都是能显示的 data URL${coverIssues.length ? '：' + coverIssues.join('; ') : ''}`
  )

  // 渲染出来的封面也不能是坏图。
  // 注意：详情面板是盖在书架网格上的，网格还在 DOM 里，
  // 所以不用关详情（关掉会把「汇总查看」按钮也带走）。
  const brokenImgs = await js<number>(`
    (() => {
      // 封面 img 自己的 class 就是 cover（不是包在 .cover img 里）
      return [...document.querySelectorAll('.book-card img.cover')]
        .filter(img => img.naturalWidth === 0).length;
    })()
  `)
  assert(brokenImgs === 0, `卡片上没有坏掉的封面图（${brokenImgs} 个）`)

  // 有封面的书，<img> 必须真的显示出图（naturalWidth > 0）
  const coverRendered = await js<{ total: number; ok: number }>(`
    (() => {
      const imgs = [...document.querySelectorAll('.book-card img.cover')];
      return {
        total: imgs.length,
        ok: imgs.filter(img => img.naturalWidth > 0).length
      };
    })()
  `)
  assert(
    coverRendered.total > 0 && coverRendered.ok === coverRendered.total,
    `封面真的渲染出来了（${coverRendered.ok}/${coverRendered.total}）`
  )

  const openSummary = await js<boolean>(`
    (() => {
      const b = [...document.querySelectorAll('.section-title-action')].find(x => x.textContent.includes('汇总查看'));
      if (!b) return false;
      b.click();
      return true;
    })()
  `)
  assert(openSummary, '点击了「汇总查看」')
  await wait(800)
  const hasOverlay = await js<boolean>(`!!document.querySelector('.notes-overlay')`)
  assert(hasOverlay, '汇总页浮层已打开')
  const summaryTitle = await js<string>(`document.querySelector('.notes-header-title')?.innerText ?? ''`)
  assert(summaryTitle === '测试之书', `汇总页标题: ${summaryTitle}`)
  const summaryCount = await js<string>(`document.querySelector('.notes-count-num')?.innerText ?? ''`)
  assert(summaryCount === '3', `汇总页显示 ${summaryCount} 条笔记`)
  const summaryGroups = await js<string[]>(`
    [...document.querySelectorAll('.notes-scroll .note-group-title')].map(e => e.textContent)
  `)
  assert(
    summaryGroups.some((g) => g.includes('第二章')),
    `汇总页里笔记按章节分组: ${summaryGroups.join(' | ')}`
  )

  // 在汇总页里直接编辑笔记
  const editedInSummary = await js<boolean>(`
    (() => {
      const b = [...document.querySelectorAll('.notes-scroll .note-actions button')].find(x => x.textContent.includes('编辑'));
      if (!b) return false;
      b.click();
      return true;
    })()
  `)
  assert(editedInSummary, '汇总页里能进入编辑态')
  await wait(400)
  await js(`
    (() => {
      const ta = document.querySelector('.notes-scroll .note-item textarea');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, '在汇总页改过的笔记');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `)
  await wait(200)
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.notes-scroll .note-actions button')].find(x => x.textContent.includes('保存'));
      b?.click();
      return true;
    })()
  `)
  await wait(900)
  assert(
    store.get().books[0].notes[0].text === '在汇总页改过的笔记',
    `汇总页的编辑已保存: ${store.get().books[0].notes[0].text}`
  )

  // 在汇总页里继续添加笔记
  await js(`
    (() => {
      const ta = document.querySelector('.notes-composer-dock .note-add textarea');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, '汇总页新加的笔记');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `)
  await wait(200)
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.notes-composer-dock .note-add-actions button')].find(x => x.textContent.includes('添加笔记'));
      b?.click();
      return true;
    })()
  `)
  await wait(900)
  assert(store.get().books[0].notes.length === 4, `汇总页里能继续加笔记，共 ${store.get().books[0].notes.length} 条`)

  // 汇总页：笔记在上面，输入框固定在底部
  const dockExists = await js<boolean>(`!!document.querySelector('.notes-composer-dock')`)
  assert(dockExists, '输入框固定在底部（notes-composer-dock）')
  const composerInsideScroll = await js<boolean>(`
    !!document.querySelector('.notes-scroll .note-add')
  `)
  assert(!composerInsideScroll, '输入框不在可滚动区域里')
  // 笔记列表在滚动区，输入框在它下面
  const order = await js<string>(`
    (() => {
      const main = document.querySelector('.notes-main');
      const kids = [...main.children].map(c => c.className);
      return kids.join(' | ');
    })()
  `)
  console.log('  汇总页结构:', order)
  assert(
    order.indexOf('notes-scroll') < order.indexOf('notes-composer-dock'),
    '笔记列表在输入框上面'
  )

  // ---- 图片点击放大 ----
  const lightboxBefore = await js<boolean>(`!!document.querySelector('.lightbox')`)
  assert(!lightboxBefore, '一开始没有灯箱')
  await js(`
    (() => {
      const img = document.querySelector('.notes-scroll .note-image img');
      if (!img) return false;
      img.click();
      return true;
    })()
  `)
  await wait(500)
  const lightboxShown = await js<boolean>(`!!document.querySelector('.lightbox')`)
  assert(lightboxShown, '点击图片后弹出放大预览')
  const lightboxSrc = await js<string>(`document.querySelector('.lightbox-img')?.src ?? ''`)
  assert(lightboxSrc.startsWith('data:image/'), '灯箱里显示的是大图')
  // 按 Esc 关闭
  await js(`
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    true
  `)
  await wait(400)
  const lightboxGone = await js<boolean>(`!document.querySelector('.lightbox')`)
  assert(lightboxGone, '按 Esc 关闭了放大预览')

  // hover 图片时鼠标变成小放大镜
  const imgCursor = await js<string>(`
    (() => {
      const img = document.querySelector('.notes-scroll .note-image img');
      if (!img) return '';
      return getComputedStyle(img).cursor;
    })()
  `)
  assert(imgCursor === 'zoom-in', `hover 图片时鼠标是小放大镜: ${imgCursor}`)

  // 汇总页左侧：拖拽排序（不再是分类排序按钮）
  const sortBtns = await js<number>(`
    document.querySelectorAll('.notes-sidebar-sort .mode-btn').length
  `)
  assert(sortBtns === 0, '没有分类排序按钮了')
  const hasHandle = await js<boolean>(`
    !!document.querySelector('.notes-book-row .drag-handle')
  `)
  assert(hasHandle, '书籍列表有拖拽手柄')
  const sidebarHint = await js<string>(`document.querySelector('.notes-sidebar-hint')?.innerText ?? ''`)
  assert(sidebarHint.includes('拖拽'), `有拖拽提示: ${sidebarHint}`)

  // ---- 10b. 汇总页左侧拖拽排序 ----
  console.log('\n### 汇总页拖拽排序 ###')
  // 给第二本书也加条笔记，让它出现在左侧列表里
  await js(`
    (async () => {
      const api = window.api;
      const d = await api.books.list();
      const b2 = d.books.find(x => x.id === 'ui-test-book-2');
      await api.notes.add(b2.id, '第二本书的笔记', { chapterIndex: 0 });
      return true;
    })()
  `)
  await wait(1200)
  // 渲染进程的内存数据是旧的，重新加载页面让 App 拉到最新数据
  await js(`window.location.reload(); true`)
  await wait(2500)
  // 打开第一本书的详情，再进汇总页
  await js(`
    (() => {
      const cards = [...document.querySelectorAll('.book-card')];
      const c = cards.find(x => x.textContent.includes('测试之书'));
      c?.click();
      return true;
    })()
  `)
  await wait(800)
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.section-title-action')].find(x => x.textContent.includes('汇总查看'));
      b?.click();
      return true;
    })()
  `)
  await wait(1200)

  const orderBefore = await js<string[]>(`
    [...document.querySelectorAll('.notes-book-title')].map(e => e.textContent)
  `)
  console.log('  拖拽前顺序:', orderBefore.join(' -> '))
  assert(orderBefore.length === 2, `左侧有 ${orderBefore.length} 本书`)
  assert(orderBefore[0] === '测试之书', '初始顺序：第一本在前')

  // 模拟 HTML5 拖拽：dragstart 第一项 -> dragover/drop 第二项
  await js(`
    (() => {
      const rows = [...document.querySelectorAll('.notes-book-row')];
      const from = rows[0], to = rows[1];
      const dt = new DataTransfer();
      from.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      to.dispatchEvent(new DragEvent('dragover', { bubbles: true, dataTransfer: dt, cancelable: true }));
      to.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: dt, cancelable: true }));
      from.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
      return true;
    })()
  `)
  await wait(900)

  const orderAfter = await js<string[]>(`
    [...document.querySelectorAll('.notes-book-title')].map(e => e.textContent)
  `)
  console.log('  拖拽后顺序:', orderAfter.join(' -> '))
  assert(orderAfter[0] === '第二本书', `拖拽后顺序变了: ${orderAfter.join(' -> ')}`)

  const savedOrder = store.get().notesBookOrder
  assert(
    savedOrder.indexOf('ui-test-book-2') < savedOrder.indexOf('ui-test-book'),
    `新顺序已保存: ${savedOrder.join(', ')}`
  )

  // 关闭汇总页
  await js(`document.querySelector('.notes-header .btn-icon').click(); true`)
  await wait(500)
  const overlayGone = await js<boolean>(`!document.querySelector('.notes-overlay')`)
  assert(overlayGone, '汇总页已关闭')

  // ---- 10c. 汇总页的搜索 ----
  console.log('\n### 汇总页搜索 ###')
  // 重新打开汇总页
  await js(`
    (() => {
      const c = [...document.querySelectorAll('.book-card')].find(x => x.textContent.includes('测试之书'));
      c?.click();
      return true;
    })()
  `)
  await wait(800)
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.section-title-action')].find(x => x.textContent.includes('汇总查看'));
      b?.click();
      return true;
    })()
  `)
  await wait(1200)

  // 搜索框在位置标签汇总的上方
  const searchBoxPos = await js<{ searchAbove: boolean }>(`
    (() => {
      const s = document.querySelector('.notes-search-row');
      const c = document.querySelector('.notes-chapter-stats');
      if (!s || !c) return { searchAbove: false };
      return { searchAbove: s.getBoundingClientRect().top < c.getBoundingClientRect().top };
    })()
  `)
  assert(searchBoxPos.searchAbove, '搜索框在位置标签汇总的上方')

  const totalNotes = await js<number>(`document.querySelectorAll('.notes-scroll .note-item').length`)
  console.log('  搜索前笔记数:', totalNotes)

  // 输入关键词
  await js(`
    (() => {
      const inp = document.querySelector('.notes-search-input');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(inp, '第二章的笔记');
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `)
  await wait(600)
  const filteredNotes = await js<number>(`document.querySelectorAll('.notes-scroll .note-item').length`)
  console.log('  搜索后笔记数:', filteredNotes)
  assert(filteredNotes > 0, `搜到了 ${filteredNotes} 条`)
  assert(filteredNotes < totalNotes, `搜索确实过滤了（${totalNotes} -> ${filteredNotes}）`)

  // 命中的关键词高亮
  const hasHighlight = await js<boolean>(`!!document.querySelector('.note-highlight')`)
  assert(hasHighlight, '命中的关键词高亮了')
  const hlText = await js<string>(`document.querySelector('.note-highlight')?.textContent ?? ''`)
  assert(hlText.includes('第二章的笔记'), `高亮的是命中的词：${hlText}`)

  // 搜别的书里的笔记
  await js(`
    (() => {
      const inp = document.querySelector('.notes-search-input');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(inp, '第二本书的笔记');
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `)
  await wait(600)
  const otherHitGroup = await js<boolean>(`!!document.querySelector('.notes-other-hits')`)
  assert(otherHitGroup, '搜到别的书里的笔记时，单独列在下面')
  const otherHitBook = await js<string>(
    `document.querySelector('.notes-other-hit-book')?.innerText ?? ''`
  )
  assert(otherHitBook.includes('第二本书'), `标注了来自哪本书：${otherHitBook}`)

  // 搜不到的东西
  await js(`
    (() => {
      const inp = document.querySelector('.notes-search-input');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(inp, '绝对不存在的关键词xyz');
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `)
  await wait(600)
  const emptyState = await js<string>(`document.querySelector('.notes-scroll .empty')?.innerText ?? ''`)
  assert(emptyState.length > 0, `没有匹配时显示空状态：${emptyState.replace(/\n/g, ' | ')}`)
  assert(emptyState.includes('没有匹配'), '空状态说明了没有匹配')

  // 清空搜索
  await js(`document.querySelector('.notes-search-clear')?.click(); true`)
  await wait(600)
  const afterClear = await js<number>(`document.querySelectorAll('.notes-scroll .note-item').length`)
  assert(afterClear === totalNotes, `清空后恢复显示全部（${afterClear} 条）`)
  const clearGone = await js<boolean>(`!document.querySelector('.notes-search-clear')`)
  assert(clearGone, '清空后清空按钮消失了')

  // ---- 10d. 位置标签可点击筛选 ----
  console.log('\n### 位置标签筛选 ###')
  const chipCount = await js<number>(`document.querySelectorAll('.notes-stat-chip').length`)
  assert(chipCount > 0, `有 ${chipCount} 个位置标签`)
  // 位置标签应该能点（是 button 元素）
  const chipsAreButtons = await js<boolean>(`
    [...document.querySelectorAll('.notes-stat-chip')].every(b => b.tagName === 'BUTTON')
  `)
  assert(chipsAreButtons, '位置标签是可点击的按钮')

  const chipTitle = await js<string>(
    `document.querySelector('.notes-stat-chip')?.innerText.replace(/\\d+$/, '').trim() ?? ''`
  )
  await js(`document.querySelector('.notes-stat-chip')?.click(); true`)
  await wait(600)
  const chipActive = await js<boolean>(
    `document.querySelector('.notes-stat-chip')?.classList.contains('active') ?? false`
  )
  assert(chipActive, `点「${chipTitle}」后高亮了`)
  const chipFiltered = await js<number>(`document.querySelectorAll('.notes-scroll .note-item').length`)
  assert(chipFiltered > 0, `筛选后还有 ${chipFiltered} 条`)
  // 筛选后只剩那个位置的笔记
  const allInChip = await js<string>(`
    (() => {
      const chips = [...document.querySelectorAll('.notes-stat-chip')];
      const active = chips.find(c => c.classList.contains('active'));
      if (!active) return 'NOACTIVE';
      const title = active.innerText.replace(/\\d+$/, '').trim();
      const groups = [...document.querySelectorAll('.notes-scroll .note-group-title')].map(g => g.textContent.replace(/\\d+$/, '').trim());
      return JSON.stringify({ title, groups });
    })()
  `)
  console.log('  筛选调试:', allInChip)
  const chipOk = (() => {
    try {
      const o = JSON.parse(allInChip)
      return Array.isArray(o.groups) && o.groups.length > 0 && o.groups.every((g) => g === o.title)
    } catch {
      return false
    }
  })()
  assert(chipOk, `筛选后只显示那个位置的笔记: ${allInChip}`)

  // 再点一次取消
  await js(`document.querySelector('.notes-stat-chip.active')?.click(); true`)
  await wait(600)
  const chipCleared = await js<boolean>(
    `!document.querySelector('.notes-stat-chip.active')`
  )
  assert(chipCleared, '再点一次取消了选择')
  const afterChipClear = await js<number>(`document.querySelectorAll('.notes-scroll .note-item').length`)
  assert(afterChipClear === totalNotes, `取消后恢复显示全部（${afterChipClear} 条）`)

  // 关闭汇总页
  await js(`document.querySelector('.notes-header .btn-icon').click(); true`)
  await wait(500)

  // ---- 11. 卡片上删除书籍 ----
  console.log('\n### 卡片删除书籍 ###')
  await closeDetail() // 关闭详情
  const booksBefore = store.get().books.length
  assert(booksBefore === 5, `删除前有 ${booksBefore} 本书`)
  const hasDelete = await js<boolean>(`!!document.querySelector('.card-delete')`)
  assert(hasDelete, '卡片上有删除按钮')
  // 第一次点击：进入确认状态
  await js(`document.querySelector('.card-delete').click(); true`)
  await wait(300)
  const confirming = await js<boolean>(`document.querySelector('.card-delete').classList.contains('confirming')`)
  assert(confirming, '第一次点击进入确认状态')
  // 第二次点击：真正删除
  await js(`document.querySelector('.card-delete').click(); true`)
  await wait(900)
  assert(store.get().books.length === 4, `书籍已删除，剩余 ${store.get().books.length} 本`)

  // ---- 12. 纸质书与网课 ----
  console.log('\n### 纸质书与网课 ###')

  // ---- 11b. 「打开」按钮：直接用系统默认程序，不再选阅读器 ----
  console.log('\n### 打开按钮 ###')
  // 找一张电子书的卡片（只有电子书才有「打开」）
  const clickedEbook = await js<boolean>(`
    (() => {
      const c = [...document.querySelectorAll('.book-card')].find(x =>
        [...x.querySelectorAll('.card-actions button')].some(b => b.textContent.trim() === '打开')
      );
      if (!c) return false;
      c.click();
      return true;
    })()
  `)
  assert(clickedEbook, '找到有「打开」按钮的电子书卡片')
  await wait(900)
  const detailOpenBtn = await js<string>(`
    (() => {
      const b = [...document.querySelectorAll('.detail-actions button')].find(x => x.textContent.trim() === '打开');
      return b ? (b.getAttribute('title') ?? '') : '';
    })()
  `)
  assert(
    detailOpenBtn.includes('默认程序'),
    `详情里的「打开」按钮说明用默认程序打开：${detailOpenBtn}`
  )
  // 不再有阅读器选择菜单
  const hasReaderMenu = await js<boolean>(`!!document.querySelector('.reader-buttons')`)
  assert(!hasReaderMenu, '不再有「用哪个阅读器打开」的按钮组')
  const hasAppleBooks = await js<string>(`
    document.body.innerText.includes('Apple Books') ? 'yes' : 'no'
  `)
  assert(hasAppleBooks === 'no', '界面上不再出现 Apple Books（跨平台）')

  // 打开详情前先关掉可能开着的浮层
  await closeDetail()

  // 找到纸质书卡片（按标题）
  const openPaper = await js<boolean>(`
    (() => {
      const card = [...document.querySelectorAll('.book-card')].find(c => c.textContent.includes('纸质测试书'));
      if (!card) return false;
      card.click();
      return true;
    })()
  `)
  assert(openPaper, '找到了纸质书卡片')
  await wait(700)

  const paperTitle = await js<string>(`document.querySelector('.detail-header-title')?.innerText ?? ''`)
  assert(paperTitle.includes('纸质书'), `详情标题标了类型：${paperTitle}`)
  const paperHasReader = await js<boolean>(`!!document.querySelector('.reader-buttons')`)
  assert(!paperHasReader, '纸质书没有「用阅读器打开」按钮')
  const paperHint = await js<string>(`document.querySelector('.detail-actions-hint')?.innerText ?? ''`)
  assert(paperHint.includes('纸质书'), `纸质书有说明：${paperHint}`)

  // ---- TXT 电子书 ----
  console.log('\n### TXT 电子书 ###')
  await closeDetail()
  const openTxt = await js<boolean>(`
    (() => {
      const card = [...document.querySelectorAll('.book-card')].find(c => c.textContent.includes('TXT测试书'));
      if (!card) return false;
      card.click();
      return true;
    })()
  `)
  assert(openTxt, '找到了 TXT 卡片')
  await wait(700)

  const txtFormat = await js<string>(`document.querySelector('.detail-submeta')?.innerText ?? ''`)
  assert(txtFormat.includes('TXT'), `详情标了格式：${txtFormat}`)
  // TXT 也有「打开」按钮（用系统默认程序打开）
  const txtHasOpen = await js<boolean>(`
    [...document.querySelectorAll('.detail-actions button')].some(b => b.textContent.trim() === '打开')
  `)
  assert(txtHasOpen, 'TXT 也有「打开」按钮')
  // 没有章节，所以不该有章节选择器
  const txtHasChapters = await js<boolean>(`!!document.querySelector('.chapter-row')`)
  assert(!txtHasChapters, 'TXT 没有章节列表')
  // 没有封面，显示占位符（不能是坏图）
  const txtCoverBroken = await js<boolean>(`
    (() => {
      const img = document.querySelector('.detail-cover img, img.detail-cover');
      return !!img && img.naturalWidth === 0;
    })()
  `)
  assert(!txtCoverBroken, 'TXT 封面不是坏图')

  // 纸质书可以填页码（先填总页数，才能换算百分比）
  await js(`
    (() => {
      const inputs = document.querySelectorAll('.page-row input');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(inputs[1], '100');
      inputs[1].dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `)
  await wait(300)
  await js(`
    (() => {
      const input = document.querySelector('.page-row input');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, '42');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `)
  await wait(300)
  const paperPct = await js<string>(`document.querySelector('.percent-row input[type=number]').value`)
  assert(paperPct === '42', `纸质书改页码联动百分比：${paperPct}%`)

  // 切到网课
  await closeDetail()
  const openWeb = await js<boolean>(`
    (() => {
      const card = [...document.querySelectorAll('.book-card')].find(c => c.textContent.includes('网课测试'));
      if (!card) return false;
      card.click();
      return true;
    })()
  `)
  assert(openWeb, '找到了网课卡片')
  await wait(700)

  const webTitle = await js<string>(`document.querySelector('.detail-header-title')?.innerText ?? ''`)
  assert(webTitle.includes('网址'), `详情标题标了类型：${webTitle}`)
  const webHasOpenUrl = await js<boolean>(`
    [...document.querySelectorAll('.detail-actions button')].some(b => b.textContent.includes('打开网页'))
  `)
  assert(webHasOpenUrl, '网课有「打开网页」按钮')
  const webHasReader = await js<boolean>(`!!document.querySelector('.reader-buttons')`)
  assert(!webHasReader, '网课没有「用阅读器打开」按钮')

  // 网址在详情里只出现一次（顶部不再重复一遍）
  const webUrlCount = await js<number>(
    `document.querySelectorAll('.detail-scroll .web-url').length`
  )
  assert(webUrlCount === 1, `网址只显示一次（实际 ${webUrlCount} 次）`)
  const urlText = await js<string>(`document.querySelector('.detail-scroll .web-url')?.innerText ?? ''`)
  assert(urlText.includes('http'), `网址显示在详情里：${urlText}`)

  // 网课显示「已看 / 总量 + 单位」（输入框的值要用 value 读，不是 innerText）
  const ratioValues = await js<string[]>(`
    [...document.querySelectorAll('.page-row input')].map(i => i.value)
  `)
  assert(ratioValues[0] === '12', `网课显示已看 ${ratioValues[0]}`)
  assert(ratioValues[1] === '40', `网课显示总量 ${ratioValues[1]}`)
  assert(ratioValues[2] === '集', `网课显示单位 ${ratioValues[2]}`)

  // 改「已看」-> 百分比跟着变
  await js(`
    (() => {
      const input = document.querySelector('.page-row input');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, '20');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `)
  await wait(300)
  const webPct = await js<string>(`document.querySelector('.percent-row input[type=number]').value`)
  assert(webPct === '50', `已看 20/40 = ${webPct}%`)

  // 拖滑块 -> 「已看」跟着变
  await js(`
    (() => {
      const input = document.querySelector('.percent-row input[type=number]');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, '25');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `)
  await wait(300)
  const webCurrent = await js<string>(`document.querySelector('.page-row input').value`)
  assert(webCurrent === '10', `25% 对应已看 ${webCurrent}`)

  // 保存
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.detail-buttons button')].find(x => x.textContent.includes('保存'));
      b?.click();
      return true;
    })()
  `)
  await wait(900)
  const webSaved = store.get().books.find((b) => b.id === 'ui-test-web')!
  assert(webSaved.progress.current === 10, `保存了已看 ${webSaved.progress.current}`)
  assert(webSaved.progress.total === 40, `保存了总量 ${webSaved.progress.total}`)
  assert(webSaved.progress.percent === 25, `保存了百分比 ${webSaved.progress.percent}`)
  assert(webSaved.progressUnit === '集', `保存了单位 ${webSaved.progressUnit}`)

  // 改单位也要能存下来
  await js(`
    (() => {
      const card = [...document.querySelectorAll('.book-card')].find(c => c.textContent.includes('网课测试'));
      card?.click();
      return true;
    })()
  `)
  await wait(700)
  await js(`
    (() => {
      const input = [...document.querySelectorAll('.page-row input')].find(i => i.classList.contains('input-unit'));
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, '讲');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `)
  await wait(300)
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.detail-buttons button')].find(x => x.textContent.includes('保存'));
      b?.click();
      return true;
    })()
  `)
  await wait(900)
  const unitSaved = store.get().books.find((b) => b.id === 'ui-test-web')!
  assert(unitSaved.progressUnit === '讲', `改了单位存成 ${unitSaved.progressUnit}`)

  // 网课卡片上显示「已看 / 总量」
  await closeDetail()
  const cardRatio = await js<string>(`
    (() => {
      const card = [...document.querySelectorAll('.book-card')].find(c => c.textContent.includes('网课测试'));
      return card?.querySelector('.chapter-label')?.innerText ?? '';
    })()
  `)
  assert(cardRatio.includes('10') && cardRatio.includes('40'), `卡片显示已看/总量：${cardRatio}`)

  // ---- 13. 添加弹窗有三个类型 ----
  console.log('\n### 添加弹窗 ###')
  // 顶部只有一个「+ 添加项目」按钮，没有「标签管理」了
  const toolbarButtons = await js<string[]>(`
    [...document.querySelectorAll('.toolbar button')].map(b => b.innerText)
  `)
  assert(
    !toolbarButtons.some((t) => t.includes('标签管理')),
    `顶部没有「标签管理」了：${toolbarButtons.join(' / ')}`
  )
  assert(
    toolbarButtons.some((t) => t.includes('添加项目')),
    `顶部有「+ 添加项目」：${toolbarButtons.join(' / ')}`
  )
  // 侧边栏标签栏那里有管理入口
  const hasManageEntry = await js<boolean>(`!!document.querySelector('.filter-title-add')`)
  assert(hasManageEntry, '侧边栏标签栏有「管理」入口')

  await js(`
    (() => {
      const b = [...document.querySelectorAll('button')].find(x => x.textContent.includes('添加项目'));
      b?.click();
      return true;
    })()
  `)
  await wait(600)

  // 弹层要挂在按钮下面，不是居中的模态框
  const popPos = await js<{
    button: { x: number; y: number; bottom: number; right: number }
    pop: { x: number; y: number; width: number }
    below: boolean
    rightAligned: boolean
    centered: boolean
  }>(`
    (() => {
      const btn = [...document.querySelectorAll('button')].find(x => x.textContent.includes('添加项目'));
      const pop = document.querySelector('.add-popover');
      if (!btn || !pop) return null;
      const b = btn.getBoundingClientRect();
      const p = pop.getBoundingClientRect();
      return {
        button: { x: b.x, y: b.y, bottom: b.bottom, right: b.right },
        pop: { x: p.x, y: p.y, width: p.width },
        below: p.top >= b.bottom - 2,
        rightAligned: Math.abs((b.right - p.right)) < 12,
        centered: Math.abs(p.left + p.width / 2 - window.innerWidth / 2) < 40
      };
    })()
  `)
  assert(!!popPos, '弹层存在')
  assert(popPos!.below, `弹层在按钮下方（按钮底 ${Math.round(popPos!.button.bottom)}，弹层顶 ${Math.round(popPos!.pop.y)}）`)
  assert(popPos!.rightAligned, '弹层右边缘和按钮对齐')
  assert(!popPos!.centered, '弹层不是居中的模态框')
  // 不是遮住整个屏幕的那种模态框
  const hasModalOverlay = await js<boolean>(`!!document.querySelector('.modal-overlay')`)
  assert(!hasModalOverlay, '没有居中的全屏遮罩')

  const addTabs = await js<string[]>(`
    [...document.querySelectorAll('.add-tab')].map(b => b.innerText)
  `)
  assert(addTabs.length === 3, `弹窗有三个类型标签：${addTabs.join(' / ')}`)
  assert(
    addTabs.some((t) => t.includes('电子书')) &&
      addTabs.some((t) => t.includes('纸质书')) &&
      addTabs.some((t) => t.includes('网址')),
    `三个类型都在（网课已改名为网址）：${addTabs.join(' / ')}`
  )
  // 没选类型时不显示表单
  const bodyEmpty = await js<number>(`document.querySelectorAll('.add-popover-body input').length`)
  assert(bodyEmpty === 0, `没选类型时不显示表单（${bodyEmpty} 个输入框）`)

  // 电子书页签：只有「选择文件」按钮，没有拖拽上传区
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.add-tab')].find(x => x.textContent.includes('电子书'));
      b?.click();
      return true;
    })()
  `)
  await wait(300)
  const dropZone = await js<boolean>(`!!document.querySelector('.drop-zone')`)
  assert(!dropZone, '电子书页签没有拖拽上传区了')
  const pickBtn = await js<string>(`
    (() => {
      const b = [...document.querySelectorAll('.add-popover-body button')].find(x => x.textContent.includes('选择文件'));
      return b ? b.textContent.trim() : '';
    })()
  `)
  assert(pickBtn.includes('选择文件'), `有「选择文件」按钮：${pickBtn}`)
  const ebookHint = await js<string>(`document.querySelector('.add-popover-body .field-hint')?.innerText ?? ''`)
  assert(
    ebookHint.includes('PDF') && ebookHint.includes('EPUB') && ebookHint.includes('TXT'),
    `写明了支持的格式：${ebookHint}`
  )
  assert(ebookHint.includes('MB'), `写明了大小上限：${ebookHint}`)

  // 切到纸质书页签
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.add-tab')].find(x => x.textContent.includes('纸质书'));
      b?.click();
      return true;
    })()
  `)
  await wait(300)
  const paperInputs = await js<number>(`document.querySelectorAll('.add-popover-body input').length`)
  assert(paperInputs >= 2, `纸质书页签有书名和作者输入框（${paperInputs} 个输入框）`)

  // 切到网址页签
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.add-tab')].find(x => x.textContent.includes('网址'));
      b?.click();
      return true;
    })()
  `)
  await wait(300)
  const hasFetch = await js<boolean>(`
    [...document.querySelectorAll('.add-popover button')].some(b => b.textContent.includes('抓标题'))
  `)
  assert(hasFetch, '网址页签有「抓标题」按钮')
  const urlPlaceholder = await js<string>(`
    document.querySelector('.add-popover-body input')?.placeholder ?? ''
  `)
  assert(urlPlaceholder.includes('http'), `网址页签第一个输入框是网址：${urlPlaceholder}`)

  // 填网址和标题，添加
  await js(`
    (() => {
      const inputs = document.querySelectorAll('.add-popover-body input');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(inputs[0], 'https://example.org/my-course');
      inputs[0].dispatchEvent(new Event('input', { bubbles: true }));
      setter.call(inputs[1], '我的网课');
      inputs[1].dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `)
  await wait(300)
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.add-popover-foot button')].find(x => x.textContent.includes('添加'));
      b?.click();
      return true;
    })()
  `)
  await wait(900)
  const webAdded = store.get().books.find((b) => b.url === 'https://example.org/my-course')
  assert(!!webAdded, '网课添加成功了')
  assert(webAdded?.kind === 'web', `类型是 web：${webAdded?.kind}`)
  assert(webAdded?.meta.title === '我的网课', `标题保存了：${webAdded?.meta.title}`)

  // 纸质书添加
  await js(`
    (() => {
      const b = [...document.querySelectorAll('button')].find(x => x.textContent.includes('添加项目'));
      b?.click();
      return true;
    })()
  `)
  await wait(500)
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.add-tab')].find(x => x.textContent.includes('纸质书'));
      b?.click();
      return true;
    })()
  `)
  await wait(300)
  await js(`
    (() => {
      const inputs = document.querySelectorAll('.add-popover-body input');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(inputs[0], '我的纸质书');
      inputs[0].dispatchEvent(new Event('input', { bubbles: true }));
      setter.call(inputs[1], '某位作者');
      inputs[1].dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `)
  await wait(300)
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.add-popover-foot button')].find(x => x.textContent.includes('添加'));
      b?.click();
      return true;
    })()
  `)
  await wait(900)
  const paperAdded = store.get().books.find((b) => b.meta.title === '我的纸质书')
  assert(!!paperAdded, '纸质书添加成功了')
  assert(paperAdded?.kind === 'paper', `类型是 paper：${paperAdded?.kind}`)
  assert(!paperAdded?.filePath, '纸质书没有文件路径')

  // ---- 多媒介文案 ----
  console.log('\n### 多媒介文案 ###')

  // 左侧状态筛选用的是通用词，不是「想读 / 在读」那套
  const sidebarStatuses = await js<string[]>(`
    [...document.querySelectorAll('.sidebar .filter-item')].map(b => b.innerText.trim())
  `)
  console.log('  侧边栏状态:', sidebarStatuses.join(' / '))
  const newStatusWords = ['待开始', '进行中', '搁置中', '已完成', '需回顾']
  for (const w of newStatusWords) {
    assert(
      sidebarStatuses.some((s) => s.includes(w)),
      `侧边栏有「${w}」`
    )
  }
  assert(
    !sidebarStatuses.some((s) => s.includes('想读') || s.includes('在读') || s.includes('弃读')),
    `侧边栏没有旧的阅读类用词：${sidebarStatuses.join(' / ')}`
  )

  // 详情页区块标题叫「状态」和「进度」，不是「阅读状态」
  const detailSections = await js<string[]>(`
    [...document.querySelectorAll('.detail-scroll > .section > .section-title')].map(e => e.textContent.trim())
  `)
  assert(
    !detailSections.some((t) => t.includes('阅读状态')),
    `详情页没有「阅读状态」：${detailSections.join(' / ')}`
  )

  // ---- 卡片按钮吸底对齐 ----
  console.log('\n### 卡片按钮对齐 ###')
  // 造几张标题长度不同的卡片，按钮底部应该齐平
  await js(`
    (() => {
      const api = window.api;
      return api.books.list().then(async (data) => {
        const mk = async (title) => {
          await api.books.addPaper(title, '作者');
        };
        await mk('短标题');
        await mk('这是一个非常非常长的标题用来测试按钮是否会对齐一二三四五六七八九十');
        await mk('中等长度的标题');
      });
    })()
  `)
  await wait(1200)
  await js(`
    (() => {
      document.querySelector('.detail-header button')?.click();
      return true;
    })()
  `)
  await wait(500)

  const cardAlign = await js<{
    tops: number[]
    bottoms: number[]
    aligned: boolean
  }>(`
    (() => {
      const cards = [...document.querySelectorAll('.book-card')];
      const tops = [], bottoms = [];
      for (const c of cards) {
        const a = c.querySelector('.card-actions');
        if (!a) continue;
        const r = a.getBoundingClientRect();
        tops.push(Math.round(r.top));
        bottoms.push(Math.round(r.bottom));
      }
      // 只看同一行（顶部接近）的卡片
      const rows = new Map();
      tops.forEach((t, i) => {
        const key = Math.round(t / 50);
        if (!rows.has(key)) rows.set(key, []);
        rows.get(key).push(bottoms[i]);
      });
      let aligned = true;
      for (const bs of rows.values()) {
        if (bs.length < 2) continue;
        if (Math.max(...bs) - Math.min(...bs) > 4) aligned = false;
      }
      return { tops, bottoms, aligned };
    })()
  `)
  console.log('  卡片按钮底部:', cardAlign.bottoms.join(', '))
  assert(cardAlign.aligned, `同一行卡片的按钮底部对齐（${cardAlign.bottoms.join(', ')}）`)

  // 纸质书卡片不显示按钮行
  const paperCardActions = await js<number>(`
    (() => {
      const c = [...document.querySelectorAll('.book-card')].find(x => x.textContent.includes('我的纸质书'));
      if (!c) return -1;
      const a = c.querySelector('.card-actions');
      return a ? a.innerText.trim().length : 0;
    })()
  `)
  assert(paperCardActions === 0, `纸质书卡片不显示按钮行（内容长度 ${paperCardActions}）`)

  // ---- 复制网址的成功提示 ----
  console.log('\n### 复制网址反馈 ###')
  await js(`
    (() => {
      const c = [...document.querySelectorAll('.book-card')].find(x => x.textContent.includes('我的网课'));
      c?.click();
      return true;
    })()
  `)
  await wait(800)
  const copyBtnText = await js<string>(`
    (() => {
      const b = [...document.querySelectorAll('.detail-actions button')].find(x => x.textContent.includes('复制'));
      return b ? b.innerText.trim() : '';
    })()
  `)
  assert(copyBtnText === '复制网址', `复制按钮初始文字：${copyBtnText}`)
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.detail-actions button')].find(x => x.textContent.includes('复制'));
      b?.click();
      return true;
    })()
  `)
  await wait(500)
  const copiedText = await js<string>(`
    (() => {
      const b = [...document.querySelectorAll('.detail-actions button')].find(x => x.textContent.includes('已复制') || x.textContent.includes('复制'));
      return b ? b.innerText.trim() : '';
    })()
  `)
  assert(copiedText === '已复制', `复制成功后按钮变成「已复制」：${copiedText}`)

  // ---- 关闭详情时的未保存提醒 ----
  console.log('\n### 未保存提醒 ###')
  // 先关掉详情
  await js(`document.querySelector('.detail-header button')?.click(); true`)
  await wait(600)

  // 打开一本书，改进度但不保存
  await js(`
    (() => {
      const c = [...document.querySelectorAll('.book-card')].find(x => x.textContent.includes('我的纸质书'));
      c?.click();
      return true;
    })()
  `)
  await wait(800)
  const noPromptBefore = await js<boolean>(`!!document.querySelector('.unsaved-modal')`)
  assert(!noPromptBefore, '刚打开时没有未保存提醒')

  // 改页码
  await js(`
    (() => {
      const inputs = document.querySelectorAll('.page-row input');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(inputs[1], '120');
      inputs[1].dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `)
  await wait(500)

  // 关详情，应该弹未保存提醒
  await js(`document.querySelector('.detail-header button')?.click(); true`)
  await wait(600)
  const hasPrompt = await js<boolean>(`!!document.querySelector('.unsaved-modal')`)
  assert(hasPrompt, '有未保存的进度时，关闭详情弹出了提醒')
  const promptText = await js<string>(`document.querySelector('.unsaved-modal')?.innerText ?? ''`)
  assert(promptText.includes('进度修改'), `提醒里列出了未保存的东西：${promptText.replace(/\n/g, ' | ')}`)
  assert(promptText.includes('保存并关闭'), '提醒里有「保存并关闭」按钮')

  // 弹窗内容居中：标题、正文、按钮都居中，按钮离边缘有距离
  const modalLayout = await js<string>(`
    (() => {
      const m = document.querySelector('.unsaved-modal');
      if (!m) return 'NO_MODAL';
      const mr = m.getBoundingClientRect();
      const header = m.querySelector('.modal-header');
      const body = m.querySelector('.modal-body');
      const footer = m.querySelector('.modal-footer');
      const btn = [...m.querySelectorAll('.modal-footer button')].find(b => b.textContent.includes('保存并关闭'));
      const info = {
        bodyAlign: body ? getComputedStyle(body).textAlign : '',
        headerJustify: header ? getComputedStyle(header).justifyContent : '',
        footerJustify: footer ? getComputedStyle(footer).justifyContent : '',
        btnCenter: btn ? Math.round((btn.getBoundingClientRect().left + btn.getBoundingClientRect().right) / 2) : 0,
        modalCenter: Math.round((mr.left + mr.right) / 2),
        btnRightGap: btn ? Math.round(mr.right - btn.getBoundingClientRect().right) : 0
      };
      return JSON.stringify(info);
    })()
  `)
  console.log('  弹窗布局:', modalLayout)
  const layout = JSON.parse(modalLayout) as {
    bodyAlign: string
    headerJustify: string
    footerJustify: string
    btnCenter: number
    modalCenter: number
    btnRightGap: number
  }
  assert(layout.bodyAlign === 'center', `正文居中: ${layout.bodyAlign}`)
  assert(layout.headerJustify === 'center', `标题居中: ${layout.headerJustify}`)
  assert(layout.footerJustify === 'center', `按钮整排居中: ${layout.footerJustify}`)
  assert(
    Math.abs(layout.btnCenter - layout.modalCenter) < 60,
    `按钮离边缘有距离（按钮中心 ${layout.btnCenter}，弹窗中心 ${layout.modalCenter}）`
  )
  assert(layout.btnRightGap >= 16, `按钮右边留了间距: ${layout.btnRightGap}px`)

  // 选「保存并关闭」
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.unsaved-modal button')].find(x => x.textContent.includes('保存并关闭'));
      b?.click();
      return true;
    })()
  `)
  await wait(1200)
  const closedAfterSave = await js<boolean>(`!document.querySelector('.detail-panel')`)
  assert(closedAfterSave, '选「保存并关闭」后详情关闭了')
  const savedProgress = store.get().books.find((b) => b.meta.title === '我的纸质书')
  assert(savedProgress?.meta.totalPages === 120, `进度已保存（总页数 ${savedProgress?.meta.totalPages}）`)

  // ---- 笔记草稿也要提醒 ----
  await js(`
    (() => {
      const c = [...document.querySelectorAll('.book-card')].find(x => x.textContent.includes('我的纸质书'));
      c?.click();
      return true;
    })()
  `)
  await wait(800)
  await js(`
    (() => {
      const ta = document.querySelector('.note-add textarea');
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(ta, '这是一条还没提交的笔记');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()
  `)
  await wait(500)
  await js(`document.querySelector('.detail-header button')?.click(); true`)
  await wait(600)
  const notePrompt = await js<string>(`document.querySelector('.unsaved-modal')?.innerText ?? ''`)
  assert(notePrompt.includes('笔记草稿'), `草稿也会触发提醒：${notePrompt.replace(/\n/g, ' | ')}`)

  // 选「放弃改动」
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.unsaved-modal button')].find(x => x.textContent.includes('放弃改动'));
      b?.click();
      return true;
    })()
  `)
  await wait(700)
  const closedAfterDiscard = await js<boolean>(`!document.querySelector('.detail-panel')`)
  assert(closedAfterDiscard, '选「放弃改动」后详情关闭了')
  const noteCount = store.get().books.find((b) => b.meta.title === '我的纸质书')?.notes.length ?? 0
  assert(noteCount === 0, `放弃后笔记没被提交（${noteCount} 条）`)

  // ---- 置顶 / 笔记模式 ----
  console.log('\n### 置顶与笔记模式 ###')
  // 工具栏里有这两个按钮
  const hasTopBtn = await js<boolean>(`
    [...document.querySelectorAll('.toolbar button')].some(b => b.textContent.includes('置顶'))
  `)
  assert(hasTopBtn, '工具栏有「置顶」按钮')
  const hasCompactBtn = await js<boolean>(`
    [...document.querySelectorAll('.toolbar button')].some(b => b.textContent.includes('笔记模式'))
  `)
  assert(hasCompactBtn, '工具栏有「笔记模式」按钮')

  // 点置顶：按钮状态变了，主进程也真的置顶了
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.toolbar button')].find(x => x.textContent.includes('置顶'));
      b?.click();
      return true;
    })()
  `)
  await wait(700)
  const topOn = await js<boolean>(`
    [...document.querySelectorAll('.toolbar button')].some(b => b.textContent.includes('已置顶'))
  `)
  assert(topOn, '点了之后按钮变成「已置顶」')
  const reallyOnTop = await win.isAlwaysOnTop()
  assert(reallyOnTop, '窗口真的置顶了')
  // 再点一次取消
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.toolbar button')].find(x => x.textContent.includes('置顶'));
      b?.click();
      return true;
    })()
  `)
  await wait(700)
  const topOff = await win.isAlwaysOnTop()
  assert(!topOff, '再点一次取消置顶')

  // 点笔记模式：窗口变窄，侧栏和卡片列表都藏起来
  const widthBefore = await js<number>(`
    (() => { const w = window.innerWidth; return w; })()
  `)
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.toolbar button')].find(x => x.textContent.includes('笔记模式'));
      b?.click();
      return true;
    })()
  `)
  await wait(1200)
  const compactState = await js<string>(`
    (() => {
      const body = document.querySelector('.body');
      const sidebar = document.querySelector('.sidebar');
      const content = document.querySelector('.content');
      const dock = document.querySelector('.detail-note-dock');
      return JSON.stringify({
        compactClass: body?.classList.contains('compact') ?? false,
        sidebarHidden: sidebar ? getComputedStyle(sidebar).display === 'none' : false,
        contentHidden: content ? getComputedStyle(content).display === 'none' : false,
        hasDock: !!dock,
        innerWidth: window.innerWidth
      });
    })()
  `)
  console.log('  笔记模式:', compactState)
  const cs = JSON.parse(compactState) as {
    compactClass: boolean
    sidebarHidden: boolean
    contentHidden: boolean
    hasDock: boolean
    innerWidth: number
  }
  assert(cs.compactClass, 'body 上加了 compact 类')
  assert(cs.sidebarHidden, '左侧栏隐藏了')
  assert(cs.contentHidden, '卡片列表隐藏了')
  assert(cs.hasDock, '笔记输入框固定在底部')
  assert(cs.innerWidth < widthBefore, `窗口变窄了（${widthBefore} -> ${cs.innerWidth}）`)
  assert(cs.innerWidth <= 420, `宽度缩到详情栏附近: ${cs.innerWidth}`)

  // 笔记输入框在窄栏时可见
  const dockVisible = await js<boolean>(`
    (() => {
      const d = document.querySelector('.detail-note-dock textarea');
      if (!d) return false;
      const r = d.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    })()
  `)
  assert(dockVisible, '窄栏时笔记输入框可见，可以直接粘贴')

  // 关掉笔记模式，恢复正常宽度
  await js(`
    (() => {
      const b = [...document.querySelectorAll('.toolbar button')].find(x => x.textContent.includes('笔记模式'));
      b?.click();
      return true;
    })()
  `)
  await wait(1200)
  const restored = await js<string>(`
    JSON.stringify({
      compactClass: document.querySelector('.body')?.classList.contains('compact') ?? false,
      sidebarHidden: (() => { const s = document.querySelector('.sidebar'); return s ? getComputedStyle(s).display === 'none' : false; })(),
      innerWidth: window.innerWidth
    })
  `)
  console.log('  恢复正常:', restored)
  const rs = JSON.parse(restored) as {
    compactClass: boolean
    sidebarHidden: boolean
    innerWidth: number
  }
  assert(!rs.compactClass, '关掉后 compact 类去掉了')
  assert(!rs.sidebarHidden, '左侧栏又回来了')
  assert(rs.innerWidth > 800, `宽度恢复了: ${rs.innerWidth}`)

  // 截图存档
  const shot = await win.webContents.capturePage()
  writeFileSync('/tmp/ui-interaction.png', shot.toPNG())

  console.log(failures ? `\n❌ ${failures} 项断言失败\n` : '\n✅ 全部通过\n')
  app.exit(failures ? 1 : 0)
})
