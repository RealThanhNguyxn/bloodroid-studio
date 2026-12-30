const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('bloodroid', {
  platform: process.platform,
  chooseDirectory: () => ipcRenderer.invoke('bloodroid:choose-directory')
})
