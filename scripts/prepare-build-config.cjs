/**
 * 按当前机器的架构裁剪 electron-builder.yml 里的 extraResources。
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
 * 解决办法：打包前跑这个脚本，
 * 把「本机装了的」那几份留下，其余的注释掉。
 * 生成的配置写到 electron-builder.build.yml，
 * 打包时用 --config 指定它（不动原来的 yml）。
 *
 * 用法：
 *   node scripts/prepare-build-config.cjs
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const SRC = path.join(ROOT, 'electron-builder.yml')
const OUT = path.join(ROOT, 'electron-builder.build.yml')

/** 本机能用上的平台包 */
function availablePackages() {
  const base = path.join(ROOT, 'node_modules', '@napi-rs')
  if (!fs.existsSync(base)) return []
  return fs
    .readdirSync(base)
    .filter((name) => name.startsWith('canvas-'))
    .filter((name) => {
      const dir = path.join(base, name)
      // 里面得有 .node 文件才算真的装了
      return fs.readdirSync(dir).some((f) => f.endsWith('.node'))
    })
    .map((name) => `@napi-rs/${name}`)
}

const available = availablePackages()
console.log('本机可用的平台包：', available.length ? available.join(', ') : '(无)')

const original = fs.readFileSync(SRC, 'utf-8')
const lines = original.split('\n')

const out = []
let inExtraResources = false

// extraResources 里每一项是两行：
//   - from: xxx
//     to: yyy
// 注释掉的时候必须把两行都带上，
// 只注释 - from 那行的话会留下一个孤立的 to:，
// 跟下一项的 to: 撞成「duplicated mapping key」。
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
    if (available.includes(pkg)) {
      out.push(line)
    } else {
      // 本机没装这个平台的包，整个条目注释掉
      out.push(`${m[1]}# 本机没装这个平台，跳过：${m[2]}`)
      skipTo = true
    }
    continue
  }

  out.push(line)
}

fs.writeFileSync(OUT, out.join('\n'), 'utf-8')
console.log(`已生成 ${path.relative(ROOT, OUT)}`)
