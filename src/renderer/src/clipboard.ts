/**
 * 复制文本到剪贴板。
 *
 * 优先用主进程的 clipboard（可靠，不要求窗口有焦点），
 * 失败再退回渲染层的 navigator.clipboard / execCommand。
 */
export async function copyText(text: string): Promise<boolean> {
  // 主进程那条路最稳
  try {
    await window.api.app.copyText(text)
    return true
  } catch {
    // 老版本主进程没这个接口，继续往下走
  }

  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // 落到兜底方案
  }

  try {
    const ta = document.createElement('textarea')
    ta.value = text
    // 挪到屏幕外，但不能 display:none —— 那样选不中
    ta.style.position = 'fixed'
    ta.style.top = '-9999px'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.focus()
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}
