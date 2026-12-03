/**
 * 平台无关性检查。
 *
 * 扫描源码里残留的 macOS 专属调用，避免在 Windows 上跑到才炸。
 *
 * 用法：
 *   npm run check:platform
 */
import { readdirSync, readFileSync, statSync } from 'fs'
import { join, dirname, relative } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')
const SRC = join(ROOT, 'src')

/** 扫描的目录 */
const DIRS = ['main', 'preload', 'renderer', 'shared']

/**
 * 需要检查的模式。
 *
 * allowed 列出的是「在有平台判断保护的前提下」可以出现的位置。
 */
interface Rule {
  pattern: RegExp
  reason: string
  /** 出现在这些文件里是允许的（必须有平台判断保护） */
  allowIn?: string[]
  /** 出现在这些文件里是允许的（本身就是平台相关的代码） */
  allowFiles?: string[]
}

const RULES: Rule[] = [
  {
    pattern: /\/usr\/bin\//,
    reason: 'macOS 的命令路径，Windows 上不存在',
    // 这两个文件里都有平台判断保护
    allowIn: ['main/parser/cover.ts', 'main/parser/pdf-cover.ts']
  },
  {
    pattern: /\bqlmanage\b/,
    reason: 'qlmanage 是 macOS 专有的缩略图工具',
    allowIn: ['main/parser/cover.ts']
  },
  {
    pattern: /\bswiftc\b/,
    reason: 'swiftc 只在 macOS 上有',
    allowIn: ['main/parser/pdf-cover.ts']
  },
  {
    pattern: /com\.apple\./,
    reason: 'macOS 的 bundle id',
    allowFiles: ['main/parser/pdf-cover.ts']
  },
  {
    pattern: /\/Applications\//,
    reason: 'macOS 的应用目录'
  },
  {
    pattern: /\bLibrary\/Application Support/,
    reason: 'macOS 的数据目录路径'
  }
]

/** 递归列出目录下的代码文件 */
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) {
      walk(full, out)
    } else if (/\.(ts|tsx)$/.test(name)) {
      out.push(full)
    }
  }
  return out
}

/** 检查一个文件里有没有平台判断保护 */
function hasPlatformGuard(content: string): boolean {
  return (
    /process\.platform\s*===/.test(content) ||
    /process\.platform\s*!==/.test(content) ||
    /platform\(\)\s*===/.test(content) ||
    /platform\(\)\s*!==/.test(content) ||
    /isMac|isWindows|isLinux/.test(content)
  )
}

function main(): void {
  const files = DIRS.flatMap((d) => walk(join(SRC, d)))
  let problems = 0

  console.log(`扫描 ${files.length} 个文件…\n`)

  for (const file of files) {
    // 统一成 / 分隔。
    //
    // 踩过的坑（CI 在 Windows 上直接失败）：
    // path.relative 在 Windows 上返回的是反斜杠（main\parser\cover.ts），
    // 而下面 allowIn / allowFiles 里写的是正斜杠（main/parser/cover.ts），
    // 于是白名单永远匹配不上，检查会误报一堆问题。
    const rel = relative(SRC, file).split(/[\\/]/).join('/')
    const content = readFileSync(file, 'utf-8')
    const lines = content.split('\n')

    for (const rule of RULES) {
      lines.forEach((line, i) => {
        if (!rule.pattern.test(line)) return
        // 注释里的提及不算问题
        const trimmed = line.trim()
        if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) {
          return
        }
        if (rule.allowFiles?.includes(rel)) return
        if (rule.allowIn?.includes(rel)) {
          // 允许，但必须真的有平台判断保护
          if (!hasPlatformGuard(content)) {
            console.error(`✗ ${rel}:${i + 1}  ${rule.reason}`)
            console.error(`    ${trimmed}`)
            console.error(`    → 缺少平台判断保护`)
            problems++
          }
          return
        }
        console.error(`✗ ${rel}:${i + 1}  ${rule.reason}`)
        console.error(`    ${trimmed}`)
        problems++
      })
    }
  }

  if (problems > 0) {
    console.error(`\n❌ 发现 ${problems} 处可能的平台绑定问题`)
    process.exit(1)
  }
  console.log('✅ 没有发现平台绑定问题')
}

main()
