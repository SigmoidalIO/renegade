/**
 * IPC channel names exposed from the Electron preload via `window.renegade`.
 * Kept deliberately tiny — only the privileged things the renderer cannot do
 * over plain HTTP to the daemon (Keychain secrets, native dialogs, daemon port).
 */
export const IpcChannels = {
  getDaemonPort: 'daemon:getPort',
  getBootInfo: 'app:getBootInfo',
  // Named secrets (API keys), encrypted in the macOS Keychain via safeStorage.
  setSecret: 'secrets:set',
  deleteSecret: 'secrets:delete',
  hasSecret: 'secrets:has',
  listSecrets: 'secrets:list',
  chooseVaultDir: 'vault:choose',
  // Open an http(s) URL in the user's default browser (e.g. OAuth consent).
  openExternal: 'app:openExternal',
  // App auto-update (electron-updater, runs in the main process).
  checkForUpdates: 'update:check',
  installUpdate: 'update:install',
  updateStatus: 'update:status', // main → renderer event (push)
} as const

export type IpcChannel = (typeof IpcChannels)[keyof typeof IpcChannels]

/** Host platform string (mirrors Node's `process.platform`). */
export type HostPlatform = 'darwin' | 'win32' | 'linux' | (string & {})

/** Info the renderer needs at boot, fetched once over IPC. */
export interface BootInfo {
  daemonPort: number
  appVersion: string
  vaultDir: string
  platform: HostPlatform
}

/** App auto-update lifecycle, pushed from main on the `updateStatus` channel.
 *  'disabled' = updates not available for this build (dev, or unsigned). */
export interface UpdateStatus {
  state:
    | 'idle'
    | 'checking'
    | 'available'
    | 'not-available'
    | 'downloading'
    | 'downloaded'
    | 'error'
    | 'disabled'
  version?: string
  percent?: number
  notes?: string
  error?: string
}

/** The typed surface the preload exposes on `window.renegade`. */
export interface RenegadeBridge {
  getBootInfo(): Promise<BootInfo>
  getDaemonPort(): Promise<number>
  /** Store a named secret (e.g. an integration API key) in the Keychain. */
  setSecret(name: string, value: string): Promise<void>
  deleteSecret(name: string): Promise<void>
  hasSecret(name: string): Promise<boolean>
  /** Names of secrets that currently have a stored value. */
  listSecrets(): Promise<string[]>
  chooseVaultDir(): Promise<string | null>
  /** Open an http(s) URL in the user's default browser. */
  openExternal(url: string): Promise<void>
  /** Trigger an update check (no-op outside a packaged, update-capable build). */
  checkForUpdates(): Promise<void>
  /** Quit and install a downloaded update. */
  installUpdate(): Promise<void>
  /** Subscribe to update-status pushes; returns an unsubscribe function. */
  onUpdateStatus(cb: (status: UpdateStatus) => void): () => void
}

declare global {
  interface Window {
    renegade: RenegadeBridge
  }
}
