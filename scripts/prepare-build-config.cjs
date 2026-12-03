/**
 * 准备打包配置：按目标平台裁剪 extraResources，必要时补装缺失的平台原生包。
 *
 * 为什么要这个：
 *
 * electron-builder.yml 里用 extraResources 显式列出
 * @napi-rs/canvas 的各个平台包（win32-x64 / win32-arm64 / darwin-arm64 ...）。
 * 但这些包是 optional dependency，
 * npm 只会在本机装「当前架构」的那一份 ——
 * 在 macOS arm64 上跑打包，node_modules 里根本没有
 * canvas-win32-x64-msvc 目录。
 *
 * electron-builder 遇到 from 路径不存在会直接报错：
 *   "file source doesn't exist: node_modules/@napi-rs/canvas-win32-x64-msvc"
 * 于是打包挂掉。
 *
 * 两种处理：
 * 1) 本机装了的 → 保留
 * 2) 本机没装的 → 尝试从 npm 拉下来放到 .canvas-cache/，
 *    这样一台 runner 就能打出多种架构的包
 *    （比如 macOS arm64 的机器打 Intel 的包）
 * 3) 还是拿不到的 → 注释掉，跳过这个平台的原生模块
 *
 * 目标平台（--target）还有第二个作用：
 * 每个 .node 有 30MB+，四个平台的全塞进包里会让 dmg 涨到 170MB。
 * 一次只打一个平台，就只带那一个平台的原生模块。
 *
 * 生成的配置写到 electron-builder.build.yml，
 * 打包时用 --config 指定它（不动原来的 yml）。
 *
 * 用法：
 *   node scripts/prepare-build-config.cjs                          # 只裁剪
 *   node scripts/prepare-build-config.cjs --fetch                  # 顺便补装缺失的包
 *   node scripts/prepare-build-config.cjs --fetch --target=darwin-x64
 */
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')

const ROOT = path.join(__dirname, '..')
const SRC = path.join(ROOT, 'electron-builder.yml')
const OUT = path.join(ROOT, 'electron-builder.build.yml')
const CACHE = path.join(ROOT, '.canvas-cache')

const FETCH = process.argv.includes('--fetch')

/** 目标平台，比如 darwin-arm64 / win32-x64。没给就按本机平台猜。 */
const TARGET = (() => {
  const arg = process.argv.find((a) => a.startsWith('--target='))
  if (arg) return arg.slice('--target='.length)
  return `${process.platform}-${process.arch}`
})()

/**
 * 目标平台 → @napi-rs/canvas 的平台包后缀。
 *
 * 注意 win32 的包名带 msvc 后缀，跟 process.platform/arch 对不上，
 * 所以这里必须显式映射，不能靠字符串拼。
 */
const TARGET_SUFFIX = {
  'darwin-arm64': 'darwin-arm64',
  'darwin-x64': 'darwin-x64',
  'win32-x64': 'win32-x64-msvc',
  'win32-arm64': 'win32-arm64-msvc',
  'win32-ia32': 'win32-ia32-msvc'
}

/** 本机装了的平台包（@napi-rs/canvas-xxx） */
function installedPackages() {
  const base = path.join(ROOT, 'node_modules', '@napi-rs')
  if (!fs.existsSync(base)) return []
  return fs
    .readdirSync(base)
    .filter((name) => name.startsWith('canvas-'))
    .filter((name) => {
      const dir = path.join(base, name)
      // 里面得有 .node 文件才算真的装了
      try {
        return fs.readdirSync(dir).some((f) => f.endsWith('.node'))
      } catch {
        return false
      }
    })
    .map((name) => `@napi-rs/${name}`)
}

/**
 * npm registry 候选列表，按顺序试。
 *
 * 默认用官方源；官方源不通时退回 npmmirror。
 * 国内开发机上官方源慢，npmmirror 快 —— 两个都留着，按顺序试就行。
 */
const REGISTRIES = [
  process.env.NPM_CONFIG_REGISTRY,
  'https://registry.npmjs.org',
  'https://registry.npmmirror.com'
].filter(Boolean)

/** 从 npm 拉一个平台包到 .canvas-cache/，成功返回 true */
function fetchPackage(pkgName) {
  const short = pkgName.replace('@napi-rs/', '')
  const target = path.join(CACHE, short)

  if (fs.existsSync(target)) {
    const hasNode = fs
      .readdirSync(target)
      .some((f) => f.endsWith('.node'))
    if (hasNode) return true
    fs.rmSync(target, { recursive: true, force: true })
  }

  fs.mkdirSync(CACHE, { recursive: true })

  for (const registry of REGISTRIES) {
    console.log(`  正在从 ${registry} 拉取 ${pkgName} …`)

    try {
      // --ignore-scripts 防止装到 node_modules 里去、破坏现有依赖
      //
      // 加超时：网络不稳时 npm pack 会一直挂着，
      // 整个打包流程就卡在那儿了。
      const tgz = execFileSync(
        'npm',
        [
          'pack',
          `${pkgName}@${CANVAS_VERSION}`,
          `--registry=${registry}`,
          '--pack-destination',
          CACHE,
          '--silent',
          '--fetch-timeout=60000',
          '--fetch-retries=2'
        ],
        {
          cwd: CACHE,
          encoding: 'utf-8',
          stdio: ['ignore', 'pipe', 'pipe'],
          timeout: 90000
        }
      ).trim()

      const tgzPath = path.join(CACHE, tgz.split('\n').pop().trim())
      const tmp = path.join(CACHE, '.extract')
      fs.rmSync(tmp, { recursive: true, force: true })
      fs.mkdirSync(tmp, { recursive: true })
      execFileSync('tar', ['-xzf', tgzPath, '-C', tmp], { stdio: 'ignore' })

      fs.renameSync(path.join(tmp, 'package'), target)
      fs.rmSync(tmp, { recursive: true, force: true })
      fs.rmSync(tgzPath, { force: true })

      const hasNode = fs.readdirSync(target).some((f) => f.endsWith('.node'))
      if (!hasNode) {
        console.log(`  ${pkgName} 里没有 .node，跳过`)
        fs.rmSync(target, { recursive: true, force: true })
        return false
      }
      console.log(`  ✓ ${pkgName} 已就绪`)
      return true
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      console.log(`  ✗ ${registry} 拉取失败：${msg}`)
      // 换下一个源继续试
    }
  }

  console.log(`  ✗ ${pkgName} 所有源都拉不到`)
  return false
}

/** @napi-rs/canvas 的版本号，跟 package-lock.json 对齐 */
const CANVAS_VERSION = (() => {
  try {
    const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf-8'))
    const p = lock.packages?.['node_modules/@napi-rs/canvas']
    if (p?.version) return p.version
  } catch {
    /* 读不到就用默认值 */
  }
  return '0.1.100'
})()

/** 配置里提到的所有平台包 */
function referencedPackages() {
  const text = fs.readFileSync(SRC, 'utf-8')
  const out = []
  const re = /^\s*- from: (node_modules\/@napi-rs\/canvas-[^\s]+)\s*$/gm
  let m
  while ((m = re.exec(text)) !== null) {
    out.push({ from: m[1], pkg: m[1].replace('node_modules/', '') })
  }
  return out
}

const referenced = referencedPackages()
const installed = installedPackages()
console.log(`目标平台：${TARGET}`)
console.log('本机装了的平台包：', installed.length ? installed.join(', ') : '(无)')

/** 目标平台对应的包名（拿不到就是 null） */
const targetSuffix = TARGET_SUFFIX[TARGET]
const targetPkg = targetSuffix ? `@napi-rs/canvas-${targetSuffix}` : null

if (!targetPkg) {
  console.warn(`⚠️  未知的目标平台 ${TARGET}，不裁剪 canvas 包`)
}

/** 最终每个包的来源路径（from） */
const sources = new Map()

for (const ref of referenced) {
  // 不是目标平台的包一律跳过 ——
  // 每个平台的 .node 有 30MB+，全带上会让安装包白白胖一大圈。
  if (targetPkg && ref.pkg !== targetPkg) {
    sources.set(ref.pkg, null)
    continue
  }

  if (installed.includes(ref.pkg)) {
    sources.set(ref.pkg, ref.from)
    continue
  }

  // 本机没装，试试从 npm 拉
  if (FETCH && fetchPackage(ref.pkg)) {
    const short = ref.pkg.replace('@napi-rs/', '')
    sources.set(ref.pkg, path.join('.canvas-cache', short))
    continue
  }

  // 拿不到，标记为跳过
  sources.set(ref.pkg, null)
}

console.log('最终用到的平台包：')
for (const [pkg, from] of sources) {
  console.log(`  ${from ? '✓' : '✗'} ${pkg}${from ? ` ← ${from}` : '（跳过）'}`)
}

// ---------------------------------------------------------------------------
// 生成配置
//
// extraResources 里每一项是两行：
//   - from: xxx
//     to: yyy
// 注释掉的时候必须把两行都带上，
// 只注释 - from 那行的话会留下一个孤立的 to:，
// 跟下一项的 to: 撞成「duplicated mapping key」。
// ---------------------------------------------------------------------------

const original = fs.readFileSync(SRC, 'utf-8')
const lines = original.split('\n')

const out = []
let inExtraResources = false
let skipTo = false

for (const line of lines) {
  // 顶层键（不带缩进）出现时，说明离开 extraResources 了
  if (/^[a-zA-Z]/.test(line) && line.trim()) {
    inExtraResources = line.startsWith('extraResources:')
    skipTo = false
    out.push(line)
    continue
  }

  if (!inExtraResources) {
    out.push(line)
    continue
  }

  // 上一项被跳过了，它的 to: 也要一起注释掉
  if (skipTo) {
    skipTo = false
    if (/^\s*to:/.test(line)) {
      out.push('#' + line)
      continue
    }
    // 不是 to: 行（说明上一项本来就没写 to:），正常输出
    out.push(line)
    continue
  }

  // extraResources 里形如：  - from: node_modules/@napi-rs/canvas-xxx
  const m = line.match(/^(\s*)- from: (node_modules\/@napi-rs\/canvas-[^\s]+)\s*$/)
  if (m) {
    const pkg = m[2].replace('node_modules/', '')
    const src = sources.get(pkg)
    if (src) {
      // 来源换了（从 .canvas-cache 取）就改写 from
      out.push(src === m[2] ? line : `${m[1]}- from: ${src}`)
    } else {
      // 这个平台用不到（或没装到），整个条目注释掉
      out.push(`${m[1]}# 不是目标平台或没装，跳过：${m[2]}`)
      skipTo = true
    }
    continue
  }

  out.push(line)
}

fs.writeFileSync(OUT, out.join('\n'), 'utf-8')
console.log(`已生成 ${path.relative(ROOT, OUT)}`)
