import type { FastifyInstance } from 'fastify'
import { StoredOAuthProvider, completeOAuth, startOAuth } from '@renegade/core'
import type { McpTransport } from '@renegade/core'
import { CustomIntegrationInput, type IntegrationInfo } from '@renegade/types'
import type { DaemonContext } from '../context.js'
import { findRuntime, listRuntime, type RuntimeIntegration } from '../integration-runtime.js'
import { fetchFavicon } from '../favicon.js'

// Maps an in-flight OAuth `state` → which integration/server the loopback
// callback should complete. In-memory: a flow lasts one browser round-trip.
const pendingFlows = new Map<string, { id: string; serverUrl: string }>()

function callbackUrl(ctx: DaemonContext): string {
  return `${ctx.selfBaseUrl ?? 'http://127.0.0.1'}/api/oauth/callback`
}

function oauthProvider(ctx: DaemonContext, r: RuntimeIntegration): StoredOAuthProvider {
  return new StoredOAuthProvider(ctx.oauth.forIntegration(r.id), callbackUrl(ctx), {
    clientName: 'Renegade',
    scope: r.scopes?.join(' '),
  })
}

function oauthTransport(ctx: DaemonContext, r: RuntimeIntegration): McpTransport {
  return { type: 'http', url: r.mcpUrl ?? '', authProvider: oauthProvider(ctx, r) }
}

/** Effective tool names: the catalog's hardcoded list, else what we discovered. */
function effectiveTools(r: RuntimeIntegration, discovered: string[] | undefined): string[] {
  return r.toolNames.length ? r.toolNames : (discovered ?? [])
}

async function toInfo(
  ctx: DaemonContext,
  r: RuntimeIntegration,
  entry:
    | { enabled?: boolean; askFirst?: boolean; allowedTools?: string[]; tools?: string[] }
    | undefined,
): Promise<IntegrationInfo> {
  return {
    id: r.id,
    name: r.name,
    category: r.category,
    tagline: r.tagline,
    description: r.description,
    auth: r.auth,
    keyUrl: r.keyUrl,
    keyLabel: r.keyLabel,
    toolNames: effectiveTools(r, entry?.tools),
    enabled: entry?.enabled ?? false,
    askFirst: entry?.askFirst ?? true,
    allowedTools: entry?.allowedTools ?? [],
    hasKey: r.auth === 'apikey' && r.secretName ? Boolean(ctx.secrets[r.secretName]) : false,
    connected: r.auth === 'oauth' ? await ctx.oauth.connected(r.id) : false,
    custom: r.custom,
    brand: r.brand,
    icon: r.icon,
  }
}

/** Connect to a server with its current credentials, list its tools, persist
 *  them. Returns [] (rather than throwing) when creds/connection are missing. */
async function discoverTools(ctx: DaemonContext, r: RuntimeIntegration): Promise<string[]> {
  let transport: McpTransport | null
  if (r.auth === 'oauth') {
    transport = (await ctx.oauth.connected(r.id)) ? oauthTransport(ctx, r) : null
  } else {
    transport = r.buildTransport?.(ctx.secrets) ?? null
  }
  if (!transport) return []
  const names = await ctx.mcp.listToolNames(transport)
  await ctx.integrations.setDiscoveredTools(r.id, names)
  return names
}

function resultPage(title: string, message: string): string {
  return `<!doctype html><meta charset="utf-8"><title>${title}</title>
<body style="font-family:system-ui;background:#faf9f5;color:#292524;display:flex;min-height:90vh;align-items:center;justify-content:center;margin:0">
<div style="text-align:center;max-width:28rem;padding:2rem">
  <h1 style="font-weight:600;font-size:1.4rem">${title}</h1>
  <p style="color:#78716c;line-height:1.5">${message}</p>
</div>`
}

export function registerIntegrationRoutes(app: FastifyInstance, ctx: DaemonContext): void {
  app.get('/api/integrations', async (): Promise<IntegrationInfo[]> => {
    const cfg = await ctx.integrations.all()
    const runtime = await listRuntime(ctx)
    return Promise.all(runtime.map((r) => toInfo(ctx, r, cfg[r.id])))
  })

  app.post('/api/integrations/:id', async (req, reply) => {
    const { id } = req.params as { id: string }
    const r = await findRuntime(ctx, id)
    if (!r) return reply.code(404).send({ error: 'unknown integration' })
    const body = req.body as {
      enabled?: boolean
      askFirst?: boolean
      allowTool?: string
      disallowTool?: string
    }
    const entry = (await ctx.integrations.all())[id]
    const tools = effectiveTools(r, entry?.tools)
    // Per-tool "always allow" toggles (allowTool must be a real tool of this integration).
    if (typeof body.allowTool === 'string' && tools.includes(body.allowTool)) {
      await ctx.integrations.setToolAllowed(id, body.allowTool, true)
    }
    if (typeof body.disallowTool === 'string') {
      await ctx.integrations.setToolAllowed(id, body.disallowTool, false)
    }
    const flags: { enabled?: boolean; askFirst?: boolean } = {}
    if (typeof body.enabled === 'boolean') flags.enabled = body.enabled
    if (typeof body.askFirst === 'boolean') flags.askFirst = body.askFirst
    if (Object.keys(flags).length) return ctx.integrations.set(id, flags)
    return (await ctx.integrations.all())[id] ?? { ok: true }
  })

  // ── Custom (user-added) MCP integrations ──────────────────────────────────
  app.post('/api/integrations/custom', async (req, reply) => {
    const parsed = CustomIntegrationInput.safeParse(req.body)
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? 'invalid input' })
    }
    const { id, name, url, auth, headerName, scopes, description, brand } = parsed.data
    if (!/^https?:\/\//i.test(url)) {
      return reply.code(400).send({ error: 'URL must start with http:// or https://' })
    }
    // Brand-tagged (template) customs already have a logo; for generic ones,
    // best-effort fetch the server's favicon so it isn't a faceless box.
    const icon = brand ? undefined : ((await fetchFavicon(url).catch(() => null)) ?? undefined)
    await ctx.custom.add({ id, name, url, auth, headerName, scopes, description, brand, icon })
    return { ok: true, id }
  })

  app.delete('/api/integrations/custom/:id', async (req) => {
    const { id } = req.params as { id: string }
    const removed = await ctx.custom.remove(id)
    if (removed) {
      await ctx.oauth.disconnect(id).catch(() => undefined)
      await ctx.integrations.remove(id)
    }
    return { ok: removed }
  })

  // Connect to a server (with current creds) and refresh its tool list. Used
  // after saving a key, connecting OAuth, or adding a custom server — and it
  // doubles as a connectivity check (surfaces a bad URL/token as a 502).
  app.post('/api/integrations/:id/refresh-tools', async (req, reply) => {
    const { id } = req.params as { id: string }
    const r = await findRuntime(ctx, id)
    if (!r) return reply.code(404).send({ error: 'unknown integration' })
    try {
      return { tools: await discoverTools(ctx, r) }
    } catch (err) {
      return reply.code(502).send({ error: err instanceof Error ? err.message : String(err) })
    }
  })

  // Begin an OAuth flow → returns the authorization URL to open in the browser.
  app.post('/api/integrations/:id/connect', async (req, reply) => {
    const { id } = req.params as { id: string }
    const r = await findRuntime(ctx, id)
    if (!r || r.auth !== 'oauth' || !r.mcpUrl) {
      return reply.code(404).send({ error: 'not an oauth integration' })
    }
    try {
      const provider = oauthProvider(ctx, r)
      const url = await startOAuth(r.mcpUrl, provider, r.scopes?.join(' '))
      if (!url) {
        // Valid/refreshable token already existed — just enable.
        await ctx.integrations.set(id, { enabled: true })
        return { authorizationUrl: null, connected: true }
      }
      const state = await ctx.oauth.stateOf(id)
      if (state) pendingFlows.set(state, { id, serverUrl: r.mcpUrl })
      return { authorizationUrl: url }
    } catch (err) {
      return reply.code(502).send({ error: err instanceof Error ? err.message : String(err) })
    }
  })

  // Loopback redirect target — exchanges the code and stores tokens.
  app.get('/api/oauth/callback', async (req, reply) => {
    const { code, state, error } = req.query as { code?: string; state?: string; error?: string }
    reply.header('Content-Type', 'text/html')
    if (error || !code || !state) {
      return reply.send(resultPage('Authorization failed', error || 'Missing authorization code.'))
    }
    const flow = pendingFlows.get(state)
    const r = flow ? await findRuntime(ctx, flow.id) : undefined
    if (!flow || !r || r.auth !== 'oauth') {
      return reply.send(resultPage('Authorization failed', 'Unknown or expired request.'))
    }
    try {
      await completeOAuth(flow.serverUrl, oauthProvider(ctx, r), code, state)
      pendingFlows.delete(state)
      await ctx.integrations.set(flow.id, { enabled: true })
      // Best-effort: now that we're authorized, discover the server's tools.
      await discoverTools(ctx, r).catch(() => undefined)
      return reply.send(
        resultPage(
          'Connected',
          `${r.name} is connected. You can close this tab and return to Renegade.`,
        ),
      )
    } catch (err) {
      return reply.send(
        resultPage('Authorization failed', err instanceof Error ? err.message : String(err)),
      )
    }
  })

  // Disconnect an OAuth integration: drop tokens + disable.
  app.post('/api/integrations/:id/disconnect', async (req) => {
    const { id } = req.params as { id: string }
    await ctx.oauth.disconnect(id)
    await ctx.integrations.set(id, { enabled: false })
    return { ok: true }
  })
}
