const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('bloodroid', {
  platform: process.platform,
  mirrorStart: args => ipcRenderer.invoke('bloodroid:mirror-start', args),
  async mirrorRead(id) {
    const packet = await ipcRenderer.invoke('bloodroid:mirror-read', id)
    if (packet.error) throw new Error(packet.error)
    return packet
  },
  mirrorStop: id => ipcRenderer.invoke('bloodroid:mirror-stop', id),
  async request(op, args = {}) {
    const result = await ipcRenderer.invoke('bloodroid:request', op, args)
    if (result.error) throw new Error(result.error)
    return result
  },
  chooseDirectory: () => ipcRenderer.invoke('bloodroid:choose-directory')
})
