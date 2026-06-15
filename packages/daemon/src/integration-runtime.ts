import { INTEGRATIONS } from '@renegade/core'
import type { IntegrationDef, McpTransport } from '@renegade/core'
import type { DaemonContext } from './context.js'
import type { CustomIntegration } from './custom-store.js'

/**
 * A unified view of an integration — static catalog entry OR user-added custom
 * one — that the routes and gatherTools resolve against. This is the single
 * place that knows how to turn a definition + the user's secrets into a
 * transport, so the rest of the daemon doesn't branch on static-vs-custom.
 */
export interface RuntimeIntegration {
  id: string
  name: string
  category: string
  tagline: string
  description: string
  /** Tool names hardcoded by the catalog (may be empty → discovered at runtime). */
  toolNames: string[]
  /** UI auth kind. A bearer-token custom server is presented as 'apikey'. */
  auth: 'apikey' | 'oauth' | 'none'
  custom: boolean
  /** Logo brand key for custom servers added from a template (e.g. "gmail"). */
  brand?: string
  /** Data-URL favicon for a generic custom server. */
  icon?: string
  keyUrl: string
  keyLabel: string
  /** Where the token lives in ctx.secrets (apikey / bearer). */
  secretName?: string
  /** OAuth server URL + scopes. */
  mcpUrl?: string
  scopes?: string[]
  /** Build a non-OAuth transport from the secrets map; null if a required token
   *  is missing. Undefined for OAuth (built with an authProvider elsewhere). */
  buildTransport?: (secrets: Record<string, string>) => McpTransport | null
}

function staticToRuntime(d: IntegrationDef): RuntimeIntegration {
  const base = {
    id: d.id,
    name: d.name,
    category: d.category,
    tagline: d.tagline,
    description: d.description,
    toolNames: d.toolNames,
    custom: false,
  }
  if (d.auth === 'apikey') {
    return {
      ...base,
      auth: 'apikey',
      keyUrl: d.keyUrl,
      keyLabel: d.keyLabel,
      secretName: d.secretName,
      buildTransport: (s) => {
        const key = s[d.secretName]
        return key ? d.transport(key) : null
      },
    }
  }
  return { ...base, auth: 'oauth', keyUrl: '', keyLabel: '', mcpUrl: d.mcpUrl, scopes: d.scopes }
}

function customToRuntime(c: CustomIntegration): RuntimeIntegration {
  const base = {
    id: c.id,
    name: c.name,
    category: 'Custom',
    tagline: c.description?.slice(0, 70) || c.url,
    description: c.description || `Custom MCP server at ${c.url}`,
    toolNames: [] as string[],
    custom: true,
    brand: c.brand,
    icon: c.icon,
  }
  if (c.auth === 'oauth') {
    return { ...base, auth: 'oauth', keyUrl: '', keyLabel: '', mcpUrl: c.url, scopes: c.scopes }
  }
  if (c.auth === 'bearer' || c.auth === 'header') {
    // bearer → "Authorization: Bearer <token>"; header → "<headerName>: <value>"
    // verbatim (e.g. Composio's "x-api-key").
    const header = c.headerName || 'Authorization'
    const prefix = c.auth === 'bearer' ? 'Bearer ' : ''
    return {
      ...base,
      auth: 'apikey',
      keyUrl: '',
      keyLabel: c.auth === 'bearer' ? 'Bearer token' : c.headerName || 'Token',
      secretName: c.id,
      buildTransport: (s) => {
        const token = s[c.id]
        return token
          ? { type: 'http', url: c.url, headers: { [header]: `${prefix}${token}` } }
          : null
      },
    }
  }
  // auth === 'none' — public, or a token already baked into the URL.
  return {
    ...base,
    auth: 'none',
    keyUrl: '',
    keyLabel: '',
    buildTransport: () => ({ type: 'http', url: c.url }),
  }
}

/** All integrations: the static catalog plus the user's custom ones. */
export async function listRuntime(ctx: DaemonContext): Promise<RuntimeIntegration[]> {
  const customs = await ctx.custom.list()
  return [...INTEGRATIONS.map(staticToRuntime), ...customs.map(customToRuntime)]
}

export async function findRuntime(
  ctx: DaemonContext,
  id: string,
): Promise<RuntimeIntegration | undefined> {
  return (await listRuntime(ctx)).find((r) => r.id === id)
}
