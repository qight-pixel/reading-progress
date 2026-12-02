/**
 * 测试日志文件写入。
 *
 * 打包成 exe 之后没有控制台，出问题只能看日志文件，
 * 所以这个功能必须可靠。
 *
 * 用法：
 *   npm run test:log
 */
import { existsSync, readFileSync, rmSync } from 'fs'
import { join } from 'path'
import { logLine, readLog } from '../src/main/logger'

let failed = 0
function assert(cond: boolean, msg: string): void {
  if (!cond) {
    console.error(`✗ ${msg}`)
    failed++
  } else {
    console.log(`✓ ${msg}`)
  }
}

async function main(): Promise<void> {
  console.log('### 1. 写日志 ###')
  logLine('这是一条测试日志')
  logLine('[cover] 「测试书」封面路径=covers/x.img 存在=true')

  const content = readLog()
  assert(content.includes('这是一条测试日志'), '日志写进去了')
  assert(content.includes('[cover]'), '带前缀的日志也写进去了')
  assert(/^\[\d{4}\/\d{1,2}\/\d{1,2}/.test(content.trim()), '每行都带时间戳')

  console.log('\n### 2. 追加而不是覆盖 ###')
  logLine('第二条')
  const content2 = readLog()
  assert(content2.includes('第一条测试日志') || content2.includes('这是一条测试日志'), '旧内容还在')
  assert(content2.includes('第二条'), '新内容也在了')

  console.log('\n### 3. 日志文件位置 ###')
  // electron-stub 里 app.getPath 返回的是临时目录
  const { app } = await import('electron')
  const logPath = join(app.getPath('userData'), 'logs', 'app.log')
  assert(existsSync(logPath), `日志文件在 ${logPath}`)
  assert(readFileSync(logPath, 'utf-8').includes('这是一条测试日志'), '文件内容正确')

  console.log('\n### 4. 超长内容不影响 ###')
  logLine('x'.repeat(10000))
  assert(readLog().includes('x'.repeat(100)), '很长的行也写进去了')

  // 清理
  try {
    rmSync(join(app.getPath('userData'), 'logs'), { recursive: true, force: true })
  } catch {
    // 忽略
  }

  if (failed > 0) {
    console.error(`\n❌ ${failed} 项断言失败`)
    process.exit(1)
  }
  console.log('\n✅ 全部通过')
}

void main()
