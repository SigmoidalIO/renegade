import { app, utilityProcess, type UtilityProcess } from 'electron'
import { existsSync } from 'node:fs'
import path from 'node:path'
import type { DaemonBootConfig } from '@renegade/types'

/**
 * Owns the standalone Fastify daemon child process. The daemon is the single
 * esbuild `.cjs` bundle; we fork it with Electron's embedded Node via
 * `utilityProcess` (no second binary to ship/sign) and learn its ephemeral
 * port from the `{type:'ready'}` message it posts over the MessagePort.
 */
export class DaemonManager {
  private proc: UtilityProcess | null = null
  private ready = false
  private secrets: Record<string, string> = {}
  private readonly portPromise: Promise<number>
  private resolvePort!: (port: number) => void
  private rejectPort!: (err: Error) => void

  constructor(private readonly boot: DaemonBootConfig) {
    this.portPromise = new Promise<number>((resolve, reject) => {
      this.resolvePort = resolve
      this.rejectPort = reject
    })
  }

  private resolveDaemonPath(): string {
    // In prod the bundle lives under Contents/Resources/daemon (extraResources);
    // in dev it's written to apps/desktop/resources/daemon by the esbuild step.
    return app.isPackaged
      ? path.join(process.resourcesPath, 'daemon', 'daemon.cjs')
      : path.join(app.getAppPath(), 'resources', 'daemon', 'daemon.cjs')
  }

  start(): void {
    const daemonPath = this.resolveDaemonPath()
    if (!existsSync(daemonPath)) {
      this.rejectPort(
        new Error(`Daemon bundle not found at ${daemonPath} — run the daemon build first.`),
      )
      return
    }

    this.proc = utilityProcess.fork(daemonPath, [], {
      serviceName: 'renegade-daemon',
      stdio: 'pipe',
      env: {
        ...process.env,
        RENEGADE_BOOT: JSON.stringify(this.boot),
        RENEGADE_APP_VERSION: app.getVersion(),
      },
    })

    this.proc.stdout?.on('data', (d: Buffer) => process.stdout.write(`[daemon] ${d}`))
    this.proc.stderr?.on('data', (d: Buffer) => process.stderr.write(`[daemon] ${d}`))

    this.proc.on('message', (msg: { type?: string; port?: number }) => {
      if (msg?.type === 'ready' && typeof msg.port === 'number') {
        this.ready = true
        this.postSecrets()
        this.resolvePort(msg.port)
      }
    })

    this.proc.on('exit', (code) => {
      console.error(`[daemon] exited with code ${code}`)
      this.proc = null
    })
  }

  getPort(): Promise<number> {
    return this.portPromise
  }

  /** Push the current secrets to the daemon (queued until it's ready). */
  pushSecrets(secrets: Record<string, string>): void {
    this.secrets = secrets
    if (this.ready) this.postSecrets()
  }

  private postSecrets(): void {
    try {
      this.proc?.postMessage({ type: 'secrets', secrets: this.secrets })
    } catch {
      // daemon gone; will re-push on next start
    }
  }

  /** Ask the daemon to shut down gracefully, force-kill after a timeout. */
  async stop(): Promise<void> {
    const proc = this.proc
    if (!proc) return
    try {
      proc.postMessage({ type: 'shutdown' })
    } catch {
      // already gone
    }
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        try {
          proc.kill()
        } catch {
          // ignore
        }
        resolve()
      }, 3000)
      proc.once('exit', () => {
        clearTimeout(timer)
        resolve()
      })
    })
    this.proc = null
  }
}
