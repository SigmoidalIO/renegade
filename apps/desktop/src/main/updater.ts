import { app, ipcMain, type BrowserWindow } from 'electron'
import electronUpdater from 'electron-updater'
import { IpcChannels, type UpdateStatus } from '@renegade/types'

// electron-updater ships a CJS default export; destructure it (works in ESM).
const { autoUpdater } = electronUpdater

/**
 * App auto-update via electron-updater (Squirrel.Mac on macOS).
 *
 * Real updates require a CODE-SIGNED build — Squirrel verifies the downloaded
 * build's Developer ID signature matches the running app. So this is inert
 * until signing is configured (and fully off in dev). It is also "no
 * kill-switch" by design: it NEVER force-quits — an update downloads in the
 * background and installs on the user's next natural quit, and the renderer can
 * offer an explicit "Restart to update" (installUpdate). The renderer decides
 * WHEN to check (on launch only if the user enabled it, or via "Check now").
 */
export function setupUpdater(getWindow: () => BrowserWindow | null): void {
  const send = (status: UpdateStatus) => {
    try {
      getWindow()?.webContents.send(IpcChannels.updateStatus, status)
    } catch {
      /* window gone */
    }
  }

  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.logger = null

  autoUpdater.on('checking-for-update', () => send({ state: 'checking' }))
  autoUpdater.on('update-available', (info) =>
    send({
      state: 'available',
      version: info.version,
      notes: typeof info.releaseNotes === 'string' ? info.releaseNotes : undefined,
    }),
  )
  autoUpdater.on('update-not-available', () => send({ state: 'not-available' }))
  autoUpdater.on('download-progress', (p) =>
    send({ state: 'downloading', percent: Math.round(p.percent) }),
  )
  autoUpdater.on('update-downloaded', (info) => send({ state: 'downloaded', version: info.version }))
  autoUpdater.on('error', (err) =>
    send({ state: 'error', error: err instanceof Error ? err.message : String(err) }),
  )

  ipcMain.handle(IpcChannels.checkForUpdates, async () => {
    // Updates need a packaged, signed build with an update feed; dev has neither.
    if (!app.isPackaged) {
      send({ state: 'disabled' })
      return
    }
    try {
      await autoUpdater.checkForUpdates()
    } catch (err) {
      send({ state: 'error', error: err instanceof Error ? err.message : String(err) })
    }
  })

  ipcMain.handle(IpcChannels.installUpdate, () => {
    try {
      autoUpdater.quitAndInstall()
    } catch {
      /* nothing downloaded to install */
    }
  })
}
