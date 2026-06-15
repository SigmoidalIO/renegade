import os from 'node:os'
import path from 'node:path'
import { DaemonBootConfig } from '@renegade/types'
import { buildServer } from './server.js'
import { createContext } from './context.js'

/**
 * Electron's `utilityProcess` child exposes `process.parentPort`. When run as a
 * plain Node process (headless), it's absent and we fall back to env/defaults.
 */
interface ParentPortLike {
  postMessage(message: unknown): void
  on(event: 'message', listener: (e: { data: unknown }) => void): void
  start?(): void
}
const parentPort = (process as unknown as { parentPort?: ParentPortLike }).parentPort

const VERSION = process.env.RENEGADE_APP_VERSION ?? '0.0.0'

function resolveBootConfig(): DaemonBootConfig {
  const raw = process.env.RENEGADE_BOOT
  if (raw) {
    try {
      return DaemonBootConfig.parse(JSON.parse(raw))
    } catch (err) {
      console.error('[daemon] invalid RENEGADE_BOOT, using defaults:', err)
    }
  }
  // Headless / dev fallback.
  const base = path.join(os.tmpdir(), 'renegade-daemon')
  return {
    userDataDir: base,
    vaultDir: path.join(base, 'vault'),
    ollamaDir: path.join(base, 'ollama'),
    modelsDir: path.join(base, 'models'),
    appVersion: VERSION,
  }
}

async function main() {
  const config = resolveBootConfig()
  const ctx = createContext(config, config.appVersion || VERSION)
  const app = await buildServer(ctx)

  const requestedPort = Number(process.env.RENEGADE_DAEMON_PORT ?? 0)
  const address = await app.listen({ host: '127.0.0.1', port: requestedPort })
  const port = (app.server.address() as { port: number }).port
  ctx.selfBaseUrl = `http://127.0.0.1:${port}`
  app.log.info({ address, port }, 'renegade daemon listening')

  // Report the chosen ephemeral port up to the Electron main process.
  parentPort?.postMessage({ type: 'ready', port })

  // Bring Ollama up in the background: reuse a running instance, or start an
  // already-installed binary (no download). Onboarding then only shows the
  // "install Ollama" step when nothing is actually installed.
  void ctx.supervisor.autoStart()

  const shutdown = async (reason: string) => {
    console.error(`[daemon] shutting down (${reason})`)
    try {
      await ctx.supervisor.stop()
      await app.close()
    } finally {
      process.exit(0)
    }
  }

  parentPort?.on('message', (e) => {
    const msg = e.data as { type?: string; secrets?: Record<string, string> } | undefined
    if (msg?.type === 'shutdown') void shutdown('parent-request')
    else if (msg?.type === 'secrets' && msg.secrets) {
      ctx.secrets = msg.secrets
    }
  })
  parentPort?.start?.()

  process.on('SIGTERM', () => void shutdown('SIGTERM'))
  process.on('SIGINT', () => void shutdown('SIGINT'))
}

main().catch((err) => {
  console.error('[daemon] fatal startup error:', err)
  process.exit(1)
})
