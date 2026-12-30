const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('bloodroid', {
  chooseDirectory: () => ipcRenderer.invoke('bloodroid:choose-directory')
})
