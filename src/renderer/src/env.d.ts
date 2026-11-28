/// <reference types="vite/client" />
import type { ReadingApi } from '../../shared/api'

declare global {
  interface Window {
    api: ReadingApi
  }
}

export {}
