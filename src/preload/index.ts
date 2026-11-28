import { contextBridge, ipcRenderer } from 'electron'
import type { ReadingApi } from '../shared/api'

const api: ReadingApi = {
  books: {
    list: () => ipcRenderer.invoke('books:list'),
    add: (filePath) => ipcRenderer.invoke('books:add', filePath),
    remove: (id) => ipcRenderer.invoke('books:remove', id),
    updateMeta: (id, patch) => ipcRenderer.invoke('books:updateMeta', id, patch),
    updateProgress: (id, patch) => ipcRenderer.invoke('books:updateProgress', id, patch),
    updateStatus: (id, status) => ipcRenderer.invoke('books:updateStatus', id, status),
    setTags: (id, tagIds) => ipcRenderer.invoke('books:setTags', id, tagIds),
    reveal: (id) => ipcRenderer.invoke('books:reveal', id)
  },
  notes: {
    add: (bookId, text, location) => ipcRenderer.invoke('notes:add', bookId, text, location),
    update: (bookId, noteId, text, location) =>
      ipcRenderer.invoke('notes:update', bookId, noteId, text, location),
    remove: (bookId, noteId) => ipcRenderer.invoke('notes:remove', bookId, noteId),
    reorderBooks: (orderedIds) => ipcRenderer.invoke('notes:reorderBooks', orderedIds)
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
    withReader: (id, reader) => ipcRenderer.invoke('open:withReader', id, reader)
  },
  app: {
    exportData: () => ipcRenderer.invoke('app:exportData')
  }
}

contextBridge.exposeInMainWorld('api', api)
