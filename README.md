# 阅读进度记录

一个完全本地运行的桌面工具，用来管理你的 PDF / EPUB 电子书、纸质书和网课，并记录阅读进度。

**支持 macOS 和 Windows**，从 [Releases](../../releases) 页面下载安装。

- 不联网，数据全部存在你自己的电脑上
- 只记录文件的路径，**不会拷贝或移动你的书**
- 看书记得用你习惯的阅读器（macOS 用预览 / Apple Books，Windows 用 WPS 等），本工具负责「在哪、读到哪、读到多少」

## 下载

前往 [Releases](../../releases) 页面下载。

| 系统 | 芯片 | 文件 | 说明 |
| --- | --- | --- | --- |
| macOS | Apple Silicon（M 系列） | `*-arm64.dmg` | 拖到「应用程序」里即可 |
| macOS | Intel | `*-x64.dmg` | 拖到「应用程序」里即可 |
| Windows | x64（绝大多数 PC） | `*-setup.exe` | 双击安装 |
| Windows | x64 | `*-portable.exe` | 免安装，双击即用 |

> **macOS 提示「无法验证开发者」？**
> 这是因为没有做苹果的公证签名。打开 dmg 后，把图标**右键拖到「应用程序」**（不要双击），然后在「应用程序」里右键点图标选「打开」，再点「打开」即可。
> 之后每次启动就不会再提示了。

> **Windows 提示「Windows 已保护你的电脑」？**
> 点「更多信息」→「仍要运行」。因为没有购买代码签名证书，这是预期行为。

## 功能

| 功能 | 说明 |
| --- | --- |
| 内容库管理 | 添加 / 移除条目，自动解析标题、作者、目录、封面 |
| 三种内容 | 电子书（PDF / EPUB / TXT）、纸质书、网课链接，统一管理 |
| 阅读进度 | 百分比、当前章节、当前页码（PDF），进度条和页码双向联动 |
| 阅读状态 | 想读 / 在读 / 搁置 / 已读 / 弃读 |
| 标签 | 自定义标签分类，支持多标签筛选和拖拽排序 |
| 笔记 | 单本笔记 + 全局汇总，支持贴图、定位到章节、关键词搜索 |
| 外部阅读器 | 一键用**系统默认程序**打开（不内置阅读器） |
| 浮动窗口 | 可置顶 + 窄栏模式，贴在旁边边读边记 |
| 数据导出 | 导出为 JSON 备份 |

## 使用

### 添加条目

点右上角「添加项目」，选类型：

- **电子书** — 支持 PDF / EPUB / TXT。点「选择文件…」挑一个文件即可，只记录路径，不会拷贝。
- **纸质书** — 手动填书名和作者，用页码记录进度。
- **网址** — 填网课链接，可以再改标题。

### 记录进度

- 拖动进度条即可改百分比，页码会跟着自动变；反过来填页码，进度条也会跟着动。
- PDF 有总页数时会自动算百分比；纸质书自己填「当前页 / 总页」。
- 章节可以手填，也可以从解析出来的目录里选。

### 记笔记

- 写完点「添加笔记」保存。笔记可以贴图，鼠标悬停图片会变成放大镜，点开能看大图。
- 位置可以直接填文字（比如「第 3 章」「p.120」），也可以从章节列表里选。
- 左侧「笔记汇总」能看所有笔记，支持关键词搜索。

### 打开文件

点书卡上的「打开」，会用**系统默认程序**打开：

- macOS：预览、Apple Books，或你设置的任何 EPUB 阅读器
- Windows：WPS、Edge，或你设置的任何 PDF 阅读器

跟你在访达 / 文件资源管理器里双击的效果完全一样。

## 常见问题

**Q：数据存在哪？能同步到别的电脑吗？**
不联网，所有数据都在本机。可以用「导出数据」导出 JSON 备份，跨平台手动迁移。

- macOS：`~/Library/Application Support/reading-progress/`
- Windows：`%APPDATA%\reading-progress\`

**Q：换电脑 / 换系统后数据没了？**
封面和笔记图片的路径是相对于数据目录存的，直接拷整个 `reading-progress` 目录过去就能用。

**Q：PDF 没有章节？**
PDF 书签依赖文件本身带大纲结构。没有书签的 PDF 只有总页数，需要自己填章节。

**Q：EPUB 章节和别的阅读器对不上？**
EPUB 章节定位用的是 spine 序号，不同阅读器对「章节」的定义可能略有差异。

## 隐私

- 完全离线运行，不收集任何数据
- 不上传你的书、笔记或任何信息
- 只在本地记录文件路径

---

## 开发

<details>
<summary>点开看开发文档</summary>

### 环境要求

- Node.js 20+
- macOS 打包需要 Xcode Command Line Tools（`xcode-select --install`）

### 开发运行

```bash
npm install
npm run dev        # 开发模式（热更新）
```

### 打包

```bash
npm run dist:mac-arm64   # macOS Apple Silicon（dmg + zip）
npm run dist:mac-x64     # macOS Intel（dmg + zip）
npm run dist:win-x64     # Windows x64（安装版 + 免安装版）
```

产物在 `release/` 目录。

> 打包前会自动跑 `prepare:build-config.cjs`，
> 把 `electron-builder.yml` 里本机没装的平台包注释掉 ——
> 否则 electron-builder 会因为「源路径不存在」直接报错。

### GitHub Actions 自动发布

推一个 `v*` 标签就会自动构建并发布 Release：

```bash
git tag v1.0.1
git push origin v1.0.1
```

也可以在 Actions 页面手动触发（只构建不发布，方便先检查产物）。

### 数据存放位置

```
~/Library/Application Support/reading-progress/     # macOS
├── data/library.json      # 内容库、进度、标签、笔记
├── covers/                # 封面图片缓存
├── note-images/           # 笔记里的图片
└── logs/app.log           # 排错用日志
```

数据文件采用「先写临时文件再 rename」的原子写入方式，写入中断不会损坏已有数据。

### 技术栈

- **Electron 33 + TypeScript + React 19 + Vite**
- **pdfjs-dist**：解析 PDF 页数与书签大纲
- **JSZip + fast-xml-parser**：解析 EPUB 的 OPF 元数据与目录
- **@napi-rs/canvas**：渲染 PDF 封面（跨平台）
- **PDFKit（Swift）**：macOS 上的 PDF 封面渲染兜底
- **JSON 文件存储**：零原生依赖，无需编译，备份直观

### 目录结构

```
src/
├── main/                 主进程
│   ├── index.ts          入口，创建窗口
│   ├── ipc.ts            所有 IPC 处理
│   ├── store.ts          JSON 持久化（原子写入）
│   ├── covers.ts         封面磁盘缓存
│   ├── canvas-native.ts  @napi-rs/canvas 原生模块加载
│   ├── cover-repair.ts   启动时补全缺失封面
│   ├── opener.ts         调用系统默认程序
│   └── parser/
│       ├── index.ts      解析入口 + 降级策略
│       ├── pdf.ts        PDF 页数 / 大纲 / 元信息
│       ├── pdf-cover-pdfjs.ts  PDF 封面渲染（跨平台）
│       ├── epub.ts       EPUB OPF / NCX / nav 目录
│       ├── cover.ts      EPUB 内嵌封面提取
│       └── txt.ts        纯文本
├── preload/index.ts      contextBridge 暴露 API
├── renderer/src/         React 界面
└── shared/types.ts       主进程与渲染层共享的类型
```

### 开发脚本

```bash
npm run typecheck        # 类型检查
npm run check:platform   # 平台无关性检查（防止残留 macOS 专属调用）
npm run test:parser -- <文件...>   # 测试解析某个 PDF / EPUB
npm run test:e2e -- <文件...>      # 端到端测试（解析→存储→持久化）
npm run test:ui          # 界面测试
npm run test:cover-win   # 封面回归测试
npm run test:pdf-flow    # PDF 流程测试
npm run capture -- /tmp/ui.png <文件...>   # 生成界面截图
```

### 应用图标

macOS 图标由 Swift 生成：

```bash
swiftc -O -o /tmp/makeicon scripts/MakeIcon.swift && /tmp/makeicon build/icon.png
```

Windows 图标：

```bash
npm run icon:win
```

</details>
