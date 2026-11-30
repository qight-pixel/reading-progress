import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { UnsavedProvider } from './components/unsaved'
import './styles.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {/* 收集各处未保存的改动，关闭详情面板时统一问用户 */}
    <UnsavedProvider>
      <App />
    </UnsavedProvider>
  </React.StrictMode>
)
