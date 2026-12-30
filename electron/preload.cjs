const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('bloodroid', {
  platform: process.platform,
  async request(op, args = {}) {
    const result = await ipcRenderer.invoke('bloodroid:request', op, args)
    if (result.error) throw new Error(result.error)
    return result
  },
  chooseDirectory: () => ipcRenderer.invoke('bloodroid:choose-directory')
})
