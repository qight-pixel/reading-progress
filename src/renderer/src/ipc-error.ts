/**
 * IPC 调用的错误包装。
 *
 * Electron 在主进程没注册某个 handler 时会抛
 * "No handler registered for 'xxx'" —— 通常是「改了代码但没重启应用」。
 * 这个错误对用户来说毫无意义，这里换成一句能看懂的话。
 */
export function friendlyError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err)

  if (msg.includes('No handler registered')) {
    const channel = /No handler registered for '([^']+)'/.exec(msg)?.[1]
    return `应用版本不一致${channel ? `（缺少 ${channel} 接口）` : ''}，请完全退出应用后重新打开`
  }
  if (msg.includes('An object could not be cloned')) {
    return '数据格式有问题，请重试'
  }
  return msg
}
