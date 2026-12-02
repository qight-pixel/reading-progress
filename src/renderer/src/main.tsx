import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { UnsavedProvider } from './components/unsaved'
import './styles.css'

/**
 * 给 <body> 加上平台标记，CSS 可以据此做少量平台适配
 * （比如 Windows 的标题栏按钮位置）。
 */
async function markPlatform(): Promise<void> {
  try {
    const p = await window.api.app.platform()
    document.body.classList.add(`platform-${p}`)
  } catch {
    // 读不到就按 macOS 处理
    document.body.classList.add('platform-darwin')
  }
}

void markPlatform()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {/* 收集各处未保存的改动，关闭详情面板时统一问用户 */}
    <UnsavedProvider>
      <App />
    </UnsavedProvider>
  </React.StrictMode>
)
