import { spawn, type ChildProcess } from 'node:child_process'
import { createWriteStream, existsSync } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import type { OllamaState, OllamaStatus } from '@renegade/types'

/**
 * Pinned standalone (MIT) Ollama release. This is the headless `ollama-darwin.tgz`
 * asset — NOT the GUI .app (which is not MIT). We never bundle it; it's fetched
 * to the app's userData on first run, so the app stays small and uninstall-clean.
 */
const PINNED_VERSION = 'v0.30.8'
const tgzUrl = (v: string) => `https://github.com/ollama/ollama/releases/download/${v}/ollama-darwin.tgz`

const DEFAULT_PORT = 11434

export interface SupervisorOptions {
  /** Where the downloaded binary is extracted. */
  ollamaDir: string
  /** OLLAMA_MODELS — keeps pulled models in a predictable, uninstall-clean place. */
  modelsDir: string
  /** Port to detect/serve on (default 11434). Configurable to avoid collisions. */
  port?: number
  version?: string
  onStatus?: (status: OllamaStatus) => void
  log?: (line: string) => void
}

/**
 * Detects, installs, spawns and supervises the Ollama sidecar. The app OWNS this
 * process: it reuses a pre-existing system Ollama if one is already running, and
 * otherwise downloads + runs its own copy.
 */
export class OllamaSupervisor {
  private state: OllamaState = 'unknown'
  private readonly hostPort: string
  private readonly defaultBaseURL: string
  private baseURL: string
  private downloadPercent?: number
  private version?: string
  private message?: string
  private proc: ChildProcess | null = null
  private stopping = false
  private ensurePromise: Promise<OllamaStatus> | null = null
  private readonly releaseVersion: string

  constructor(private readonly opts: SupervisorOptions) {
    this.releaseVersion = opts.version ?? PINNED_VERSION
    this.hostPort = `127.0.0.1:${opts.port ?? DEFAULT_PORT}`
    this.defaultBaseURL = `http://${this.hostPort}`
    this.baseURL = this.defaultBaseURL
  }

  getStatus(): OllamaStatus {
    return {
      state: this.state,
      baseURL: this.baseURL,
      downloadPercent: this.downloadPercent,
      version: this.version,
      message: this.message,
    }
  }

  getBaseURL(): string {
    return this.baseURL
  }

  private set(partial: Partial<OllamaStatus> & { state?: OllamaState }): void {
    if (partial.state) this.state = partial.state
    if ('baseURL' in partial && partial.baseURL) this.baseURL = partial.baseURL
    if ('downloadPercent' in partial) this.downloadPercent = partial.downloadPercent
    if ('version' in partial) this.version = partial.version
    if ('message' in partial) this.message = partial.message
    this.opts.onStatus?.(this.getStatus())
  }

  private log(line: string): void {
    this.opts.log?.(line)
  }

  /** True if an Ollama server answers on the given base URL. */
  async probe(baseURL = this.baseURL): Promise<boolean> {
    try {
      const res = await fetch(`${baseURL}/`, { signal: AbortSignal.timeout(800) })
      if (!res.ok) return false
      const text = await res.text()
      return text.toLowerCase().includes('ollama is running')
    } catch {
      return false
    }
  }

  /**
   * Probe-only detection for boot: marks state `external` (system Ollama running),
   * or `absent` (nothing running). Never downloads or spawns.
   */
  async detect(): Promise<OllamaStatus> {
    if (this.state === 'running' || this.state === 'external') return this.getStatus()
    if (await this.probe(this.defaultBaseURL)) {
      this.set({ state: 'external', baseURL: this.defaultBaseURL })
      void this.captureVersion()
    } else {
      this.set({ state: 'absent' })
    }
    return this.getStatus()
  }

  /**
   * Boot behavior: reuse a running instance, or START an already-installed
   * binary (NO download) so a previously-installed-but-stopped Ollama comes up
   * automatically. Only marks 'absent' when nothing is installed — that (and
   * only that) is when onboarding should offer to download it. Downloading is an
   * explicit user action, never done here.
   */
  async autoStart(): Promise<OllamaStatus> {
    if (this.state === 'running' || this.state === 'external') return this.getStatus()
    // A running instance OR a present binary → let ensureRunning bring it up.
    // Because the binary exists, ensureRunning spawns it without downloading.
    if ((await this.probe(this.defaultBaseURL)) || (await this.findBinary())) {
      return this.ensureRunning()
    }
    this.set({ state: 'absent' })
    return this.getStatus()
  }

  /**
   * Make sure Ollama is reachable: reuse a system instance, else install + spawn.
   * Safe to call repeatedly — concurrent calls share one in-flight attempt.
   */
  ensureRunning(): Promise<OllamaStatus> {
    if (this.state === 'running' || this.state === 'external') {
      return Promise.resolve(this.getStatus())
    }
    if (!this.ensurePromise) {
      this.ensurePromise = this.doEnsure().finally(() => {
        this.ensurePromise = null
      })
    }
    return this.ensurePromise
  }

  private async doEnsure(): Promise<OllamaStatus> {
    try {
      // 1) Reuse an already-running system Ollama (Homebrew / official app / Docker).
      if (await this.probe(this.defaultBaseURL)) {
        this.set({ state: 'external', baseURL: this.defaultBaseURL, message: undefined })
        void this.captureVersion()
        return this.getStatus()
      }
      // 2) Ensure the standalone binary is present.
      if (!(await this.findBinary())) {
        await this.download()
      }
      // 3) Spawn and wait for health.
      await this.startServer()
      return this.getStatus()
    } catch (err) {
      this.set({ state: 'error', message: err instanceof Error ? err.message : String(err) })
      return this.getStatus()
    }
  }

  /** Locate the extracted `ollama` executable (layout can vary by release). */
  private async findBinary(): Promise<string | null> {
    const candidates = [
      path.join(this.opts.ollamaDir, 'ollama'),
      path.join(this.opts.ollamaDir, 'bin', 'ollama'),
    ]
    for (const c of candidates) {
      if (existsSync(c)) return c
    }
    return null
  }

  async download(): Promise<void> {
    this.set({ state: 'downloading', downloadPercent: 0 })
    await fs.mkdir(this.opts.ollamaDir, { recursive: true })
    const url = tgzUrl(this.releaseVersion)
    const tgzPath = path.join(this.opts.ollamaDir, 'ollama-darwin.tgz')
    this.log(`downloading ${url}`)

    // Idle watchdog: abort if the connection stalls (no chunk for 60s) so a dead
    // download surfaces as an error instead of hanging the install indefinitely.
    const ac = new AbortController()
    const IDLE_MS = 60_000
    let idle: ReturnType<typeof setTimeout> | undefined
    const bumpIdle = () => {
      if (idle) clearTimeout(idle)
      idle = setTimeout(() => ac.abort(), IDLE_MS)
    }
    const stalled = () =>
      new Error('Ollama download stalled — no data for 60s. Check your connection and try again.')

    bumpIdle()
    let res: Response
    try {
      res = await fetch(url, { signal: ac.signal })
    } catch (err) {
      if (idle) clearTimeout(idle)
      throw ac.signal.aborted ? stalled() : err
    }
    if (!res.ok || !res.body) {
      if (idle) clearTimeout(idle)
      throw new Error(`Ollama download failed: HTTP ${res.status}`)
    }
    const total = Number(res.headers.get('content-length') ?? 0)
    let completed = 0
    let lastPct = -1

    const out = createWriteStream(tgzPath)
    const reader = res.body.getReader()
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        if (value) {
          bumpIdle()
          completed += value.length
          if (!out.write(value)) {
            await new Promise<void>((resolve) => out.once('drain', resolve))
          }
          if (total) {
            const pct = Math.round((completed / total) * 100)
            if (pct !== lastPct) {
              lastPct = pct
              this.set({ state: 'downloading', downloadPercent: pct })
            }
          }
        }
      }
    } catch (err) {
      throw ac.signal.aborted ? stalled() : err
    } finally {
      if (idle) clearTimeout(idle)
    }
    await new Promise<void>((resolve, reject) => out.end((err?: Error | null) => (err ? reject(err) : resolve())))

    await this.extract(tgzPath)
    await fs.rm(tgzPath, { force: true })
    await this.clearQuarantine()
    const bin = await this.findBinary()
    if (!bin) throw new Error('Ollama binary not found after extraction')
    await fs.chmod(bin, 0o755).catch(() => undefined)
    this.log(`installed ollama at ${bin}`)
  }

  private extract(tgzPath: string): Promise<void> {
    // macOS bsdtar handles .tgz natively — no npm tar dependency needed.
    return new Promise((resolve, reject) => {
      const p = spawn('tar', ['-xzf', tgzPath, '-C', this.opts.ollamaDir], { stdio: 'ignore' })
      p.on('error', reject)
      p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`tar exited ${code}`))))
    })
  }

  /** Strip the quarantine xattr so the unsigned binary runs without Gatekeeper prompts (dev). */
  private clearQuarantine(): Promise<void> {
    return new Promise((resolve) => {
      const p = spawn('xattr', ['-dr', 'com.apple.quarantine', this.opts.ollamaDir], {
        stdio: 'ignore',
      })
      p.on('error', () => resolve())
      p.on('exit', () => resolve())
    })
  }

  private async startServer(): Promise<void> {
    const bin = await this.findBinary()
    if (!bin) throw new Error('Ollama binary missing')
    this.set({ state: 'starting', baseURL: this.defaultBaseURL, downloadPercent: undefined })

    this.proc = spawn(bin, ['serve'], {
      env: {
        ...process.env,
        OLLAMA_HOST: this.hostPort,
        OLLAMA_MODELS: this.opts.modelsDir,
        // Single-user chat: keep at most one model resident, so switching models
        // evicts the previous one instead of stacking several multi-GB models in
        // memory. (Only applies to the Ollama instance WE spawn — a pre-existing
        // system Ollama keeps its own config; the per-request keep_alive bounds
        // that case instead.)
        OLLAMA_MAX_LOADED_MODELS: '1',
      },
      stdio: 'pipe',
    })
    this.proc.stdout?.on('data', (d: Buffer) => this.log(`[ollama] ${d.toString().trim()}`))
    this.proc.stderr?.on('data', (d: Buffer) => this.log(`[ollama] ${d.toString().trim()}`))
    this.proc.on('exit', (code) => {
      this.proc = null
      // Only flag an error for an UNEXPECTED exit — not our own stop().
      if (!this.stopping && (this.state === 'running' || this.state === 'starting')) {
        this.set({ state: 'error', message: `ollama serve exited (${code})` })
      }
    })

    const healthy = await this.waitHealthy(25_000)
    if (!healthy) throw new Error('Ollama did not become healthy in time')
    this.set({ state: 'running', message: undefined })
    void this.captureVersion()
  }

  private async waitHealthy(timeoutMs: number): Promise<boolean> {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      if (await this.probe(this.defaultBaseURL)) return true
      await new Promise((r) => setTimeout(r, 400))
    }
    return false
  }

  private async captureVersion(): Promise<void> {
    try {
      const res = await fetch(`${this.baseURL}/api/version`, { signal: AbortSignal.timeout(1500) })
      if (res.ok) {
        const json = (await res.json()) as { version?: string }
        if (json.version) this.set({ version: json.version })
      }
    } catch {
      // best-effort
    }
  }

  /** Graceful stop of our managed process (no-op for an external instance). */
  async stop(): Promise<void> {
    const proc = this.proc
    if (!proc) return
    this.stopping = true
    proc.kill('SIGTERM')
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        try {
          proc.kill('SIGKILL')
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
    this.stopping = false
  }
}
