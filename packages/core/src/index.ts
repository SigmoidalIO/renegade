import type { HealthResponse } from '@renegade/types'

export const CORE_VERSION = '0.0.0'

/**
 * Build the daemon's health payload. Lives in `core` (not the daemon shell) so
 * the same logic is reusable if the daemon is ever run headless or embedded.
 */
export function buildHealth(version: string, startedAt: number): HealthResponse {
  return {
    ok: true,
    service: 'renegade-daemon',
    version,
    uptimeMs: Math.max(0, Date.now() - startedAt),
  }
}

export { OllamaSupervisor, type SupervisorOptions } from './ollama/supervisor.js'
export { OllamaClient } from './ollama/client.js'
export { resolveModel, type ResolveOptions, type ProviderCredentials } from './providers/registry.js'
export { VaultStore } from './vault/store.js'
export { CURATED_CATALOG } from './catalog.js'
export { INTEGRATIONS, type IntegrationDef, type McpHttpTransport } from './integrations/catalog.js'
export { McpManager, type ActiveIntegration, type BuiltTools, type McpTransport } from './mcp/manager.js'
export {
  StoredOAuthProvider,
  startOAuth,
  completeOAuth,
  type OAuthRecord,
  type OAuthRecordStore,
} from './mcp/oauth.js'
