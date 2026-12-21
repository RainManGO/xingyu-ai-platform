import { contextBridge, ipcRenderer } from "electron";
contextBridge.exposeInMainWorld("xingyu", {
  openExternal: (url) => ipcRenderer.invoke("xingyu:openExternal", url)
});
