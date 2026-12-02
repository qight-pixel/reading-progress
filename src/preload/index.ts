import { contextBridge, ipcRenderer } from 'electron'
import type { ReadingApi } from '../shared/api'

const api: ReadingApi = {
  books: {
    list: () => ipcRenderer.invoke('books:list'),
    add: (filePath) => ipcRenderer.invoke('books:add', filePath),
    addPaper: (title, author) => ipcRenderer.invoke('books:addPaper', title, author),
    fetchWebMeta: (url) => ipcRenderer.invoke('books:fetchWebMeta', url),
    addWeb: (url, title) => ipcRenderer.invoke('books:addWeb', url, title),
    setWebCover: (id, imageUrl) => ipcRenderer.invoke('books:setWebCover', id, imageUrl),
    openUrl: (id) => ipcRenderer.invoke('books:openUrl', id),
    remove: (id) => ipcRenderer.invoke('books:remove', id),
    updateMeta: (id, patch) => ipcRenderer.invoke('books:updateMeta', id, patch),
    updateProgress: (id, patch) => ipcRenderer.invoke('books:updateProgress', id, patch),
    updateUnit: (id, unit) => ipcRenderer.invoke('books:updateUnit', id, unit),
    updateStatus: (id, status) => ipcRenderer.invoke('books:updateStatus', id, status),
    setTags: (id, tagIds) => ipcRenderer.invoke('books:setTags', id, tagIds),
    reveal: (id) => ipcRenderer.invoke('books:reveal', id)
  },
  notes: {
    add: (bookId, text, location, images) =>
      ipcRenderer.invoke('notes:add', bookId, text, location, images),
    update: (bookId, noteId, text, location, images) =>
      ipcRenderer.invoke('notes:update', bookId, noteId, text, location, images),
    remove: (bookId, noteId) => ipcRenderer.invoke('notes:remove', bookId, noteId),
    reorderBooks: (orderedIds) => ipcRenderer.invoke('notes:reorderBooks', orderedIds),
    reorder: (bookId, orderedIds) => ipcRenderer.invoke('notes:reorder', bookId, orderedIds),
    pickImages: () => ipcRenderer.invoke('notes:pickImages'),
    saveImage: (dataUrl) => ipcRenderer.invoke('notes:saveImage', dataUrl)
  },
  tags: {
    create: (name, color) => ipcRenderer.invoke('tags:create', name, color),
    rename: (id, name) => ipcRenderer.invoke('tags:rename', id, name),
    remove: (id) => ipcRenderer.invoke('tags:remove', id),
    reorder: (orderedIds) => ipcRenderer.invoke('tags:reorder', orderedIds)
  },
  meta: {
    parse: (filePath) => ipcRenderer.invoke('meta:parse', filePath),
    pickFile: () => ipcRenderer.invoke('meta:pickFile')
  },
  open: {
    withSystem: (id) => ipcRenderer.invoke('open:withSystem', id)
  },
  log: {
    openFolder: () => ipcRenderer.invoke('log:openFolder')
  },
  app: {
    exportData: () => ipcRenderer.invoke('app:exportData'),
    version: () => ipcRenderer.invoke('app:version'),
    copyText: (text: string) => ipcRenderer.invoke('app:copyText', text),
    platform: () => ipcRenderer.invoke('app:platform')
  },
  window: {
    getState: () => ipcRenderer.invoke('window:getState'),
    setAlwaysOnTop: (enabled) => ipcRenderer.invoke('window:setAlwaysOnTop', enabled),
    setCompact: (enabled) => ipcRenderer.invoke('window:setCompact', enabled)
  }
}

contextBridge.exposeInMainWorld('api', api)
