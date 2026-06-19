import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
// Import from the zod-free `/ipc` subpath so the sandboxed preload stays tiny.
import { IpcChannels, type RenegadeBridge, type UpdateStatus } from '@renegade/types/ipc'

// One function per channel, args validated in main. The renderer never sees
// raw ipcRenderer, API keys, or Node — only this typed surface.
const bridge: RenegadeBridge = {
  getBootInfo: () => ipcRenderer.invoke(IpcChannels.getBootInfo),
  getDaemonPort: () => ipcRenderer.invoke(IpcChannels.getDaemonPort),
  setSecret: (name, value) => ipcRenderer.invoke(IpcChannels.setSecret, name, value),
  deleteSecret: (name) => ipcRenderer.invoke(IpcChannels.deleteSecret, name),
  hasSecret: (name) => ipcRenderer.invoke(IpcChannels.hasSecret, name),
  listSecrets: () => ipcRenderer.invoke(IpcChannels.listSecrets),
  chooseVaultDir: () => ipcRenderer.invoke(IpcChannels.chooseVaultDir),
  openExternal: (url) => ipcRenderer.invoke(IpcChannels.openExternal, url),
  checkForUpdates: () => ipcRenderer.invoke(IpcChannels.checkForUpdates),
  installUpdate: () => ipcRenderer.invoke(IpcChannels.installUpdate),
  onUpdateStatus: (cb: (status: UpdateStatus) => void) => {
    const listener = (_e: IpcRendererEvent, status: UpdateStatus) => cb(status)
    ipcRenderer.on(IpcChannels.updateStatus, listener)
    return () => ipcRenderer.removeListener(IpcChannels.updateStatus, listener)
  },
}

contextBridge.exposeInMainWorld('renegade', bridge)
