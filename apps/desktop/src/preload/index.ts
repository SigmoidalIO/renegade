import { contextBridge, ipcRenderer } from 'electron'
// Import from the zod-free `/ipc` subpath so the sandboxed preload stays tiny.
import { IpcChannels, type RenegadeBridge } from '@renegade/types/ipc'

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
}

contextBridge.exposeInMainWorld('renegade', bridge)
