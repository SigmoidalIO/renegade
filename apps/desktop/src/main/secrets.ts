import { app, safeStorage } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

/**
 * Named secrets (API keys) encrypted at rest with Electron safeStorage
 * (macOS Keychain-backed). Lives in main only; decrypted values are handed to
 * the daemon over the MessagePort, never written to the vault or the renderer.
 */
export class SecretStore {
  private readonly file = path.join(app.getPath('userData'), 'secrets.bin')
  private cache: Record<string, string> = {}
  private loaded = false

  private load(): void {
    if (this.loaded) return
    this.loaded = true
    try {
      if (existsSync(this.file) && safeStorage.isEncryptionAvailable()) {
        this.cache = JSON.parse(safeStorage.decryptString(readFileSync(this.file)))
      }
    } catch {
      this.cache = {}
    }
  }

  private persist(): void {
    try {
      if (!safeStorage.isEncryptionAvailable()) return
      writeFileSync(this.file, safeStorage.encryptString(JSON.stringify(this.cache)))
    } catch {
      // best-effort; a failed write just means the secret isn't persisted
    }
  }

  set(name: string, value: string): void {
    this.load()
    this.cache[name] = value
    this.persist()
  }

  delete(name: string): void {
    this.load()
    delete this.cache[name]
    this.persist()
  }

  has(name: string): boolean {
    this.load()
    return Boolean(this.cache[name])
  }

  list(): string[] {
    this.load()
    return Object.keys(this.cache)
  }

  /** Snapshot of all secrets, for injection into the daemon. */
  all(): Record<string, string> {
    this.load()
    return { ...this.cache }
  }
}
