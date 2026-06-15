import { z } from 'zod'
import { ProviderKind } from './provider.js'

/** `GET /health` response. */
export const HealthResponse = z.object({
  ok: z.literal(true),
  service: z.literal('renegade-daemon'),
  version: z.string(),
  uptimeMs: z.number(),
})
export type HealthResponse = z.infer<typeof HealthResponse>

/** Lifecycle state of the Ollama sidecar that the daemon supervises. */
export const OllamaState = z.enum([
  'unknown', // not yet checked
  'absent', // not installed and not running anywhere
  'downloading', // fetching/extracting the standalone binary
  'starting', // spawned, waiting for health
  'running', // healthy and reachable
  'external', // a pre-existing system Ollama we're reusing
  'error',
])
export type OllamaState = z.infer<typeof OllamaState>

export const OllamaStatus = z.object({
  state: OllamaState,
  /** Base URL the daemon will talk to, e.g. http://127.0.0.1:11434. */
  baseURL: z.string().optional(),
  /** Set while state === 'downloading'. */
  downloadPercent: z.number().min(0).max(100).optional(),
  version: z.string().optional(),
  message: z.string().optional(),
})
export type OllamaStatus = z.infer<typeof OllamaStatus>

/** Which cloud providers currently have a usable key (reported to the UI). */
export const ProviderStatus = z.object({
  configured: z.array(ProviderKind),
})
export type ProviderStatus = z.infer<typeof ProviderStatus>

/**
 * Events pushed to the renderer over `GET /api/events` (SSE). A discriminated
 * union keyed on `type`.
 */
export const DaemonEvent = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ollama-status'), status: OllamaStatus }),
  z.object({ type: z.literal('vault-changed'), conversationId: z.string() }),
  z.object({ type: z.literal('hello'), version: z.string() }),
])
export type DaemonEvent = z.infer<typeof DaemonEvent>

/** Config the Electron main process injects into the daemon when forking it. */
export const DaemonBootConfig = z.object({
  userDataDir: z.string(),
  vaultDir: z.string(),
  /** Where Ollama models + the downloaded binary live. */
  ollamaDir: z.string(),
  modelsDir: z.string(),
  appVersion: z.string(),
})
export type DaemonBootConfig = z.infer<typeof DaemonBootConfig>
