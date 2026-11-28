# 阅读进度记录

一个完全本地运行的 macOS 桌面工具，用来管理你的 PDF / EPUB 电子书，并记录阅读进度。

- 不联网，数据全部存在你自己的电脑上
- 只记录文件的路径，**不会拷贝或移动你的书**
- 看书记得用你习惯的阅读器（Apple Books / WPS / 预览），本工具负责「在哪、读到哪、读到多少」

## 功能

| 功能 | 说明 |
| --- | --- |
| 书架管理 | 添加 / 移除书籍，自动解析标题、作者、目录、封面 |
| 阅读进度 | 百分比、当前章节、当前页码（PDF） |
| 阅读状态 | 想读 / 在读 / 搁置 / 已读 / 弃读 |
| 标签 | 自定义标签分类，支持多标签筛选 |
| 外部阅读器 | 一键用 Apple Books / WPS / 预览打开 |
| 检索排序 | 按书名作者搜索，按最近阅读 / 添加时间 / 书名 / 进度排序 |
| 数据导出 | 导出为 JSON 备份 |

## 环境要求

- macOS（用到 Apple Books、PDFKit 等系统能力）
- Node.js 20+
- Xcode Command Line Tools（用于编译 PDF 封面渲染工具，`xcode-select --install`）

## 开发运行

```bash
npm install
npm run dev        # 开发模式（热更新）
```

首次给 PDF 提取封面时会用 `swiftc` 编译一次 `scripts/PDFCover.swift`，
编译结果缓存在 `~/Library/Application Support/reading-progress/bin/pdfcover`，之后直接复用。

## 打包

```bash
npm run dist:mac-dmg   # 生成 dmg
npm run dist:mac       # 只生成 .app 目录（更快）
```

产物在 `release/` 目录。

> **注意**：`dist:mac` 只产出 `.app` 目录，不会自动打开应用。
> 跑完命令后手动双击 `release/mac-arm64/阅读进度记录.app`，或者用：
> ```bash
> open "release/mac-arm64/阅读进度记录.app"
> ```
>
> 如果想让它出现在「应用程序」里：
> ```bash
> cp -R "release/mac-arm64/阅读进度记录.app" /Applications/
> ```
>
> 打包过程需要联网下载 Electron 运行时（约 100MB），首次会比较慢。

### 应用图标

图标由 `scripts/MakeIcon.swift` 生成，改样式后重新生成：

```bash
swiftc -O -o /tmp/makeicon scripts/MakeIcon.swift && /tmp/makeicon build/icon.png
```

## 数据存放位置

```
~/Library/Application Support/reading-progress/
├── data/library.json      # 书架、进度、标签
├── covers/                # 封面图片缓存
└── bin/pdfcover           # 编译好的 PDF 渲染工具
```

数据文件采用「先写临时文件再 rename」的原子写入方式，写入中断不会损坏已有数据。

## 技术栈

- **Electron + TypeScript + React 19 + Vite**
- **pdfjs-dist**：解析 PDF 页数与书签大纲
- **JSZip + fast-xml-parser**：解析 EPUB 的 OPF 元数据与目录
- **PDFKit（Swift）**：渲染 PDF 封面（pdfjs 在 Node 下渲染中文字体会空白，PDFKit 正常）
- **JSON 文件存储**：零原生依赖，无需编译，备份直观

## 目录结构

```
src/
├── main/                 主进程
│   ├── index.ts          入口，创建窗口
│   ├── ipc.ts            所有 IPC 处理
│   ├── store.ts          JSON 持久化（原子写入）
│   ├── book.ts           书籍记录构造
│   ├── covers.ts         封面磁盘缓存
│   ├── opener.ts         调用外部阅读器
│   └── parser/
│       ├── index.ts      解析入口 + 降级策略
│       ├── pdf.ts        PDF 页数 / 大纲 / 元信息
│       ├── pdf-cover.ts  PDFKit 封面渲染
│       ├── epub.ts       EPUB OPF / NCX / nav 目录
│       └── cover.ts      EPUB 内嵌封面提取
├── preload/index.ts      contextBridge 暴露 API
├── renderer/src/         React 界面
└── shared/types.ts       主进程与渲染层共享的类型
```

## 开发脚本

```bash
npm run typecheck        # 类型检查
npm run test:parser -- <文件...>   # 测试解析某个 PDF / EPUB
npm run test:e2e -- <文件...>      # 端到端测试（解析→存储→持久化）
npm run capture -- /tmp/ui.png <文件...>   # 生成界面截图
```

## 已知限制

- PDF 书签依赖文件本身带有大纲结构；没有书签的 PDF 只有总页数，无法自动生成章节
- EPUB 章节定位用的是 spine 序号，不同阅读器的「章节」定义可能略有差异
- 阅读时长统计目前只记录了字段，暂未在界面上展示
