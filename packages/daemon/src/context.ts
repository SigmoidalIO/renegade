import type { DaemonBootConfig, ProviderKind } from '@renegade/types'
import { McpManager, OllamaClient, OllamaSupervisor, VaultStore } from '@renegade/core'
import type { ProviderCredentials } from '@renegade/core'
import { EventBus } from './events.js'
import { IntegrationStore } from './integration-store.js'
import { CustomIntegrationStore } from './custom-store.js'
import { OAuthStore } from './oauth-store.js'

/** Shared services threaded through every route. */
export interface DaemonContext {
  config: DaemonBootConfig
  version: string
  startedAt: number
  bus: EventBus
  supervisor: OllamaSupervisor
  ollama: OllamaClient
  vault: VaultStore
  /** Named secrets (API keys) pushed from main over the MessagePort. */
  secrets: Record<string, string>
  /** Cloud provider credentials, set over the MessagePort by main (M2). */
  credentials: Map<ProviderKind, ProviderCredentials>
  /** MCP integrations: config persistence + tool builder. */
  integrations: IntegrationStore
  /** User-added (custom) MCP integration definitions. */
  custom: CustomIntegrationStore
  /** OAuth token/client persistence for OAuth-based integrations. */
  oauth: OAuthStore
  mcp: McpManager
  /** The daemon's own loopback base URL, e.g. http://127.0.0.1:54321 (set at boot,
   *  used as the OAuth redirect target). */
  selfBaseUrl?: string
}

export function createContext(config: DaemonBootConfig, version: string): DaemonContext {
  const bus = new EventBus()
  const ollama = new OllamaClient('http://127.0.0.1:11434')

  const supervisor = new OllamaSupervisor({
    ollamaDir: config.ollamaDir,
    modelsDir: config.modelsDir,
    onStatus: (status) => {
      if (status.baseURL) ollama.setBaseURL(status.baseURL)
      bus.emit({ type: 'ollama-status', status })
    },
    log: (line) => console.error(line),
  })

  return {
    config,
    version,
    startedAt: Date.now(),
    bus,
    supervisor,
    ollama,
    vault: new VaultStore(config.vaultDir),
    secrets: {},
    credentials: new Map(),
    integrations: new IntegrationStore(config.userDataDir),
    custom: new CustomIntegrationStore(config.userDataDir),
    oauth: new OAuthStore(config.userDataDir),
    mcp: new McpManager(),
  }
}
