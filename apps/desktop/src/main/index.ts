import { app, BrowserWindow, ipcMain, Menu, shell } from 'electron'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { IpcChannels, type BootInfo, type DaemonBootConfig } from '@renegade/types'
import { DaemonManager } from './daemon.js'
import { SecretStore } from './secrets.js'
import { setupUpdater } from './updater.js'

// Set the product name early so app.getPath('userData') resolves to
// ~/Library/Application Support/Renegade (not the @renegade/desktop pkg name).
app.setName('Renegade')

let mainWindow: BrowserWindow | null = null
let daemon: DaemonManager | null = null
let secrets: SecretStore | null = null

function buildBootConfig(): DaemonBootConfig {
  const userData = app.getPath('userData')
  const cfg: DaemonBootConfig = {
    userDataDir: userData,
    vaultDir: path.join(userData, 'vault'),
    ollamaDir: path.join(userData, 'ollama'),
    modelsDir: path.join(userData, 'models'),
    appVersion: app.getVersion(),
  }
  for (const dir of [cfg.vaultDir, cfg.ollamaDir, cfg.modelsDir]) {
    mkdirSync(dir, { recursive: true })
  }
  return cfg
}

function buildAppMenu(): void {
  // Sets the macOS menu bar. The app-menu *items* (About/Hide/Quit Renegade)
  // use app.name. The bold app-name title itself is the bundle's CFBundleName —
  // "Electron" while running in dev, but "Renegade" in the packaged .app
  // (electron-builder productName). Edit/View/Window use standard roles.
  const template: Electron.MenuItemConstructorOptions[] = [
    { role: 'appMenu' },
    { role: 'editMenu' },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 760,
    minHeight: 520,
    show: false,
    titleBarStyle: 'hiddenInset',
    backgroundColor: '#faf9f5',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  mainWindow.once('ready-to-show', () => mainWindow?.show())
  // target=_blank / window.open → OS browser.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })
  // Plain <a href> clicks go through will-navigate (not the handler above). Send
  // any off-origin http(s) link to the default browser instead of letting it
  // replace the app's own document.
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const here = mainWindow?.webContents.getURL() ?? ''
    let target: URL
    try {
      target = new URL(url)
    } catch {
      return
    }
    let sameOrigin = false
    try {
      sameOrigin = here !== '' && target.origin === new URL(here).origin
    } catch {
      sameOrigin = false
    }
    const isHttp = target.protocol === 'http:' || target.protocol === 'https:'
    if (isHttp && !sameOrigin) {
      event.preventDefault()
      void shell.openExternal(url)
    }
  })

  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) {
    void mainWindow.loadURL(devUrl)
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

function registerIpc(boot: DaemonBootConfig): void {
  ipcMain.handle(IpcChannels.getDaemonPort, () => daemon!.getPort())
  ipcMain.handle(
    IpcChannels.getBootInfo,
    async (): Promise<BootInfo> => ({
      daemonPort: await daemon!.getPort(),
      appVersion: app.getVersion(),
      vaultDir: boot.vaultDir,
      platform: process.platform,
    }),
  )

  // Keychain-backed named secrets (integration API keys). On change, re-push
  // the full set to the daemon so it can (re)connect MCP servers.
  ipcMain.handle(IpcChannels.setSecret, (_e, name: string, value: string) => {
    secrets!.set(name, value)
    daemon!.pushSecrets(secrets!.all())
  })
  ipcMain.handle(IpcChannels.deleteSecret, (_e, name: string) => {
    secrets!.delete(name)
    daemon!.pushSecrets(secrets!.all())
  })
  ipcMain.handle(IpcChannels.hasSecret, (_e, name: string) => secrets!.has(name))
  ipcMain.handle(IpcChannels.listSecrets, () => secrets!.list())
  ipcMain.handle(IpcChannels.chooseVaultDir, () => null)
  // Open external links (e.g. OAuth consent) in the default browser — http(s) only.
  ipcMain.handle(IpcChannels.openExternal, (_e, url: string) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
  })
}

void app.whenReady().then(() => {
  const boot = buildBootConfig()
  secrets = new SecretStore()
  daemon = new DaemonManager(boot)
  daemon.start()
  daemon.pushSecrets(secrets.all()) // queued; delivered when the daemon reports ready
  registerIpc(boot)
  setupUpdater(() => mainWindow)
  buildAppMenu()
  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

// Tear down the daemon (and, later, the Ollama sidecar) before exiting.
let quitting = false
app.on('before-quit', (e) => {
  if (quitting) return
  e.preventDefault()
  quitting = true
  void daemon?.stop().finally(() => app.quit())
})
