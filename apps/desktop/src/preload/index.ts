import { contextBridge, ipcRenderer } from 'electron'

// Minimal bridge: only openExternal. No require / fs / process / ipcRenderer exposed.
contextBridge.exposeInMainWorld('xingyu', {
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke('xingyu:openExternal', url),
})
