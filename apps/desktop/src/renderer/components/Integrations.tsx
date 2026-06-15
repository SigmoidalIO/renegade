import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Check,
  ChevronRight,
  ExternalLink,
  KeyRound,
  Link2,
  Loader2,
  Plug,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react'
import type { IntegrationInfo } from '@renegade/types'
import { cn } from '@renegade/ui'
import { useAppStore } from '../lib/store.js'
import { useApi, useSelectedCapabilities } from '../lib/hooks.js'
import { friendlyModel } from '../lib/modelName.js'
import { IntegrationLogo } from '../lib/integrationLogo.js'

function Toggle({
  on,
  disabled,
  onChange,
}: {
  on: boolean
  disabled?: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={cn(
        'relative h-5 w-9 shrink-0 rounded-full transition disabled:opacity-40',
        on ? 'bg-emerald-500' : 'bg-stone-300',
      )}
      aria-pressed={on}
    >
      <span
        className={cn(
          'absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all',
          on ? 'left-[18px]' : 'left-0.5',
        )}
      />
    </button>
  )
}

export function Integrations() {
  const api = useApi()
  const open = useAppStore((s) => s.integrationsOpen)
  const setOpen = useAppStore((s) => s.setIntegrationsOpen)
  const [items, setItems] = useState<IntegrationInfo[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState('')
  const [connecting, setConnecting] = useState(false)
  const [refreshingTools, setRefreshingTools] = useState(false)
  // Bumped to abandon an in-flight OAuth wait (cancel / navigate away / retry),
  // so a cancelled flow can't leave the button stuck on "Waiting…".
  const connectToken = useRef(0)
  const caps = useSelectedCapabilities()
  const selectedModel = useAppStore((s) => s.selectedModel)
  const modelLacksTools = Boolean(selectedModel) && caps.length > 0 && !caps.includes('tools')

  const selected = items.find((it) => it.id === selectedId) ?? null

  async function refresh() {
    if (!api) return
    try {
      setItems(await api.integrations())
    } catch {
      /* daemon not ready */
    }
  }

  useEffect(() => {
    if (open) void refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, api])

  // Reset draft + abandon any in-flight OAuth wait when switching views.
  useEffect(() => {
    setDraft('')
    connectToken.current++
    setConnecting(false)
  }, [selectedId])

  function close() {
    setOpen(false)
    setSelectedId(null)
    setAdding(false)
  }

  async function saveKey(it: IntegrationInfo) {
    const key = draft.trim()
    if (!key || !window.renegade) return
    await window.renegade.setSecret(it.id, key)
    setDraft('')
    // Give the daemon a moment to receive the pushed secret, then discover the
    // server's tools (best-effort — also validates the key).
    await new Promise((r) => setTimeout(r, 250))
    await api?.refreshTools(it.id).catch(() => undefined)
    void refresh()
  }

  async function removeKey(it: IntegrationInfo) {
    if (!window.renegade) return
    await window.renegade.deleteSecret(it.id)
    if (it.enabled && api) await api.setIntegration(it.id, { enabled: false })
    setTimeout(() => void refresh(), 200)
  }

  // Add a user-defined MCP server. Throws (with the daemon's message) so the
  // form can show why it failed; rolls back a bad non-OAuth server.
  async function addCustom(input: {
    name: string
    url: string
    auth: 'none' | 'bearer' | 'header' | 'oauth'
    token?: string
    headerName?: string
    brand?: string
  }): Promise<void> {
    if (!api) throw new Error('Daemon not ready')
    const id = `custom-${crypto.randomUUID()}`
    const needsSecret = input.auth === 'bearer' || input.auth === 'header'
    if (needsSecret && input.token && window.renegade) {
      await window.renegade.setSecret(id, input.token)
      await new Promise((r) => setTimeout(r, 250))
    }
    await api.addCustomIntegration({
      id,
      name: input.name,
      url: input.url,
      auth: input.auth,
      headerName: input.headerName || undefined,
      brand: input.brand,
    })
    if (input.auth !== 'oauth') {
      // Validate connectivity + discover tools now; undo if the server is unreachable.
      try {
        await api.refreshTools(id)
      } catch (err) {
        await api.removeCustomIntegration(id).catch(() => undefined)
        if (needsSecret) await window.renegade?.deleteSecret(id).catch(() => undefined)
        throw err
      }
    }
    await refresh()
    setAdding(false)
    setSelectedId(id)
  }

  async function removeCustom(it: IntegrationInfo) {
    if (!api) return
    await api.removeCustomIntegration(it.id)
    if (window.renegade) await window.renegade.deleteSecret(it.id).catch(() => undefined)
    setSelectedId(null)
    void refresh()
  }

  async function patch(id: string, p: { enabled?: boolean; askFirst?: boolean }) {
    if (!api) return
    await api.setIntegration(id, p)
    void refresh()
  }

  async function toggleTool(id: string, tool: string, allow: boolean) {
    if (!api) return
    await api.setIntegration(id, allow ? { allowTool: tool } : { disallowTool: tool })
    void refresh()
  }

  // Re-connect to the server and re-list its tools — e.g. after enabling apps in
  // Pipedream, or to surface a server whose tool list was empty at connect time.
  async function refreshTools(it: IntegrationInfo) {
    if (!api || refreshingTools) return
    setRefreshingTools(true)
    try {
      await api.refreshTools(it.id)
      await refresh()
    } catch {
      /* surfaced by the unchanged tool list */
    } finally {
      setRefreshingTools(false)
    }
  }

  // OAuth "Connect": open the consent URL in the browser, then poll until the
  // daemon's loopback callback completes the flow (connected flips true).
  async function connect(it: IntegrationInfo) {
    if (!api || !window.renegade) return
    const token = ++connectToken.current // supersede any prior wait, allow retry
    setConnecting(true)
    try {
      const { authorizationUrl, connected } = await api.connectIntegration(it.id)
      if (connected || !authorizationUrl) {
        await refresh()
        return
      }
      await window.renegade.openExternal(authorizationUrl)
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 1500))
        if (connectToken.current !== token) return // cancelled / superseded
        const next = await api.integrations().catch(() => null)
        if (!next) continue
        setItems(next)
        if (next.find((x) => x.id === it.id)?.connected) break
      }
    } catch {
      /* surfaced via unchanged "Connect" state */
    } finally {
      if (connectToken.current === token) setConnecting(false)
    }
  }

  // Stop waiting for an OAuth redirect (the user closed/abandoned the browser tab).
  function cancelConnect() {
    connectToken.current++
    setConnecting(false)
  }

  async function disconnect(it: IntegrationInfo) {
    if (!api) return
    await api.disconnectIntegration(it.id)
    void refresh()
  }

  // Group by category, preserving first-seen order. Fall back to "Integrations"
  // so a stale daemon (no category field yet) still renders cleanly.
  const categories = useMemo(() => {
    const map = new Map<string, IntegrationInfo[]>()
    for (const it of items) {
      const cat = it.category || 'Integrations'
      const arr = map.get(cat) ?? []
      arr.push(it)
      map.set(cat, arr)
    }
    return [...map.entries()]
  }, [items])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-6 backdrop-blur-sm"
      onClick={close}
    >
      <div
        className="flex max-h-[84vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-stone-50 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex shrink-0 items-center justify-between border-b border-stone-200 px-5 py-3.5">
          {selected ? (
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              className="flex items-center gap-2 rounded-lg px-1.5 py-1 text-stone-600 transition hover:bg-stone-200/70"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="font-medium">{selected.name}</span>
            </button>
          ) : adding ? (
            <button
              type="button"
              onClick={() => setAdding(false)}
              className="flex items-center gap-2 rounded-lg px-1.5 py-1 text-stone-600 transition hover:bg-stone-200/70"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="font-medium">Add custom MCP</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <Plug className="h-5 w-5 text-stone-500" />
              <h2 className="font-serif text-xl font-medium text-stone-800">Integrations</h2>
            </div>
          )}
          <button
            type="button"
            onClick={close}
            className="rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-200/70 hover:text-stone-600"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        {selected ? (
          <IntegrationDetail
            it={selected}
            draft={draft}
            setDraft={setDraft}
            onSaveKey={() => void saveKey(selected)}
            onRemoveKey={() => void removeKey(selected)}
            onPatch={(p) => void patch(selected.id, p)}
            onToggleTool={(t, allow) => void toggleTool(selected.id, t, allow)}
            onRefreshTools={() => void refreshTools(selected)}
            refreshingTools={refreshingTools}
            onConnect={() => void connect(selected)}
            onCancelConnect={cancelConnect}
            onDisconnect={() => void disconnect(selected)}
            onRemove={() => void removeCustom(selected)}
            connecting={connecting}
            modelLacksTools={modelLacksTools}
          />
        ) : adding ? (
          <AddCustom onSubmit={addCustom} onCancel={() => setAdding(false)} />
        ) : (
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
            <p className="text-sm text-stone-500">
              Connect tools your AI can use during a chat. Enable one and add its API key to turn it
              on. Works with tool-capable models (e.g. Qwen3, Llama&nbsp;3.x).
            </p>

            {modelLacksTools && selectedModel && (
              <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-700">
                The selected model (
                <span className="font-medium">{friendlyModel(selectedModel.model).name}</span>) can’t
                call tools. Switch to a tool-capable model (e.g. Qwen3) for these to run.
              </div>
            )}

            {categories.map(([category, list]) => (
              <section key={category}>
                <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-stone-400">
                  {category}
                </h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {list.map((it) => (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => setSelectedId(it.id)}
                      className="group flex items-center gap-3 rounded-xl border border-stone-200 bg-white p-3 text-left transition hover:border-stone-300 hover:shadow-sm"
                    >
                      <IntegrationLogo id={it.id} name={it.name} brand={it.brand} icon={it.icon} size={40} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-medium text-stone-800">{it.name}</span>
                          {it.enabled && (
                            <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                              On
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 truncate text-xs text-stone-500">
                          {it.tagline || it.description}
                        </p>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-stone-300 transition group-hover:text-stone-500" />
                    </button>
                  ))}
                </div>
              </section>
            ))}

            {items.length === 0 && (
              <p className="py-2 text-center text-sm text-stone-400">
                No integrations yet — add one with the button below.
              </p>
            )}
          </div>
        )}

        {/* Pinned footer so "Add a custom MCP server" is always visible (not lost
            below the scroll). Only in the browse view. */}
        {!selected && !adding && (
          <footer className="shrink-0 border-t border-stone-200 px-5 py-3">
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-stone-300 bg-white/40 px-3 py-2.5 text-sm font-medium text-stone-600 transition hover:border-stone-400 hover:bg-white"
            >
              <Plus className="h-4 w-4" /> Add a custom MCP server
            </button>
          </footer>
        )}
      </div>
    </div>
  )
}

function IntegrationDetail({
  it,
  draft,
  setDraft,
  onSaveKey,
  onRemoveKey,
  onPatch,
  onToggleTool,
  onRefreshTools,
  refreshingTools,
  onConnect,
  onCancelConnect,
  onDisconnect,
  onRemove,
  connecting,
  modelLacksTools,
}: {
  it: IntegrationInfo
  draft: string
  setDraft: (v: string) => void
  onSaveKey: () => void
  onRemoveKey: () => void
  onPatch: (p: { enabled?: boolean; askFirst?: boolean }) => void
  onToggleTool: (tool: string, allow: boolean) => void
  onRefreshTools: () => void
  refreshingTools: boolean
  onConnect: () => void
  onCancelConnect: () => void
  onDisconnect: () => void
  onRemove: () => void
  connecting: boolean
  modelLacksTools: boolean
}) {
  // "Ready" = authenticated: a key is saved, OAuth is connected, or no auth needed.
  const ready = it.auth === 'oauth' ? it.connected : it.auth === 'none' ? true : it.hasKey
  return (
    <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
      {/* Hero */}
      <div className="flex items-start gap-4">
        <IntegrationLogo id={it.id} name={it.name} brand={it.brand} icon={it.icon} size={56} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-medium text-stone-800">{it.name}</h2>
            {it.enabled && (
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                Enabled
              </span>
            )}
          </div>
          <div className="text-xs uppercase tracking-wide text-stone-400">{it.category}</div>
          <p className="mt-1.5 text-sm leading-relaxed text-stone-600">{it.description}</p>
        </div>
      </div>

      {modelLacksTools && (
        <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-700">
          Your selected model can’t call tools — switch to a tool-capable model (e.g. Qwen3) for
          this to run.
        </div>
      )}

      {/* Auth: OAuth "Connect" or an API key */}
      {it.auth === 'oauth' ? (
        <div>
          <div className="mb-1.5 text-sm font-medium text-stone-700">Connection</div>
          {it.connected ? (
            <div className="flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm">
              <Check className="h-4 w-4 text-emerald-600" />
              <span className="text-stone-600">Connected</span>
              <button
                type="button"
                onClick={onDisconnect}
                className="ml-auto flex items-center gap-1 rounded-md px-2 py-1 text-xs text-stone-500 transition hover:bg-rose-50 hover:text-rose-600"
              >
                <Trash2 className="h-3.5 w-3.5" /> Disconnect
              </button>
            </div>
          ) : connecting ? (
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-lg bg-stone-200 px-4 py-2 text-sm font-medium text-stone-500">
                <Loader2 className="h-4 w-4 animate-spin" /> Waiting for authorization…
              </span>
              <button
                type="button"
                onClick={onCancelConnect}
                className="rounded-lg px-3 py-2 text-sm font-medium text-stone-500 transition hover:bg-stone-200/70 hover:text-stone-700"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onConnect}
              className="inline-flex items-center gap-2 rounded-lg bg-stone-800 px-4 py-2 text-sm font-medium text-stone-50 transition hover:bg-stone-700"
            >
              <Link2 className="h-4 w-4" /> Connect
            </button>
          )}
          <p className="mt-1.5 text-xs text-stone-400">
            Opens your browser to authorize. Tokens are stored locally on your machine.
          </p>
        </div>
      ) : it.auth === 'none' ? (
        <div className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm text-stone-600">
          No authentication required — this server is public or carries its token in the URL.
        </div>
      ) : (
        <div>
          <div className="mb-1.5 text-sm font-medium text-stone-700">API key</div>
          {it.hasKey ? (
            <div className="flex items-center gap-2 rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm">
              <Check className="h-4 w-4 text-emerald-600" />
              <span className="text-stone-600">{it.keyLabel} saved</span>
              <button
                type="button"
                onClick={onRemoveKey}
                className="ml-auto flex items-center gap-1 rounded-md px-2 py-1 text-xs text-stone-500 transition hover:bg-rose-50 hover:text-rose-600"
              >
                <Trash2 className="h-3.5 w-3.5" /> Remove
              </button>
            </div>
          ) : (
            <>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <KeyRound className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                <input
                  type="password"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && onSaveKey()}
                  placeholder={it.keyLabel}
                  className="w-full rounded-lg border border-stone-300 bg-white py-2 pl-8 pr-2 text-sm outline-none focus:border-stone-400"
                />
              </div>
              <button
                type="button"
                onClick={onSaveKey}
                disabled={!draft.trim()}
                className="rounded-lg bg-stone-800 px-4 py-2 text-sm font-medium text-stone-50 transition enabled:hover:bg-stone-700 disabled:opacity-40"
              >
                Save
              </button>
            </div>
            <a
              href={it.keyUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-1.5 inline-flex items-center gap-1 text-xs text-blue-600 hover:underline"
            >
              Get a free key at {it.keyUrl.replace(/^https?:\/\//, '')} <ExternalLink className="h-3 w-3" />
            </a>
          </>
          )}
        </div>
      )}

      {/* Enable + consent */}
      <div className="space-y-3 border-t border-stone-200 pt-4">
        <label className="flex items-center justify-between gap-2 text-sm">
          <span className={cn('font-medium', ready ? 'text-stone-700' : 'text-stone-400')}>
            Enabled
            <span className="ml-2 font-normal text-stone-400">
              {ready
                ? 'available to the model in chats'
                : it.auth === 'oauth'
                  ? 'connect first'
                  : 'add an API key first'}
            </span>
          </span>
          <Toggle on={it.enabled} disabled={!ready} onChange={(v) => onPatch({ enabled: v })} />
        </label>

        {ready && (
          <label className="flex items-center justify-between gap-2 text-sm">
            <span className="font-medium text-stone-700">
              Ask before each tool call
              <span className="ml-2 font-normal text-stone-400">confirm before this runs</span>
            </span>
            <Toggle on={it.askFirst} onChange={(v) => onPatch({ askFirst: v })} />
          </label>
        )}
      </div>

      {/* Tools */}
      <div className="border-t border-stone-200 pt-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-stone-700">
            Tools <span className="font-normal text-stone-400">({it.toolNames.length})</span>
          </span>
          {ready && (
            <button
              type="button"
              onClick={onRefreshTools}
              disabled={refreshingTools}
              title="Re-connect and re-list this server's tools"
              className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-stone-500 transition hover:bg-stone-200/70 disabled:opacity-50"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', refreshingTools && 'animate-spin')} />
              {refreshingTools ? 'Refreshing…' : 'Refresh'}
            </button>
          )}
        </div>
        {it.toolNames.length === 0 ? (
          <p className="text-xs text-stone-400">
            {ready
              ? 'No tools yet. For an aggregator like Pipedream, enable the apps you want on its page, then hit Refresh.'
              : 'This server’s tools become available once you connect.'}
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {it.toolNames.map((t) => {
              const always = it.allowedTools.includes(t)
              const interactive = ready && it.askFirst
              return (
              <button
                key={t}
                type="button"
                disabled={!interactive}
                onClick={() => onToggleTool(t, !always)}
                title={
                  interactive
                    ? always
                      ? 'Always allowed — click to require approval again'
                      : 'Click to always allow (skip the approval prompt)'
                    : t
                }
                className={cn(
                  'flex items-center gap-1 rounded-md px-2 py-1 font-mono text-[11px] transition',
                  interactive && always
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-stone-100 text-stone-500',
                  interactive ? 'cursor-pointer hover:bg-stone-200' : 'cursor-default',
                )}
              >
                  {interactive && always && <Check className="h-3 w-3" />}
                  {t}
                </button>
              )
            })}
          </div>
        )}
        {ready && it.askFirst && (
          <p className="mt-2 text-xs text-stone-400">
            Click a tool to “always allow” it — that one skips the approval prompt while the others
            still ask.
          </p>
        )}
      </div>

      {it.custom && (
        <div className="border-t border-stone-200 pt-4">
          <button
            type="button"
            onClick={onRemove}
            className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-stone-500 transition hover:bg-rose-50 hover:text-rose-600"
          >
            <Trash2 className="h-3.5 w-3.5" /> Remove this integration
          </button>
        </div>
      )}
    </div>
  )
}

const AUTH_OPTIONS = [
  { id: 'none', label: 'None', hint: 'Public, or token in the URL' },
  { id: 'bearer', label: 'API token', hint: 'Sent as a Bearer header' },
  { id: 'oauth', label: 'OAuth', hint: 'Authorize in browser' },
] as const

function AddCustom({
  onSubmit,
  onCancel,
}: {
  onSubmit: (input: {
    name: string
    url: string
    auth: 'none' | 'bearer' | 'oauth'
    token?: string
  }) => Promise<void>
  onCancel: () => void
}) {
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [auth, setAuth] = useState<'none' | 'bearer' | 'oauth'>('bearer')
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const canSubmit =
    name.trim().length > 0 &&
    /^https?:\/\//i.test(url.trim()) &&
    (auth !== 'bearer' || token.trim().length > 0)

  async function submit() {
    if (!canSubmit || busy) return
    setBusy(true)
    setError(null)
    try {
      await onSubmit({
        name: name.trim(),
        url: url.trim(),
        auth,
        token: auth === 'bearer' ? token.trim() : undefined,
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add this server.')
    } finally {
      setBusy(false)
    }
  }

  const inputCls =
    'w-full rounded-lg border border-stone-300 bg-white py-2 px-3 text-sm outline-none focus:border-stone-400'

  return (
    <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
      <p className="text-sm text-stone-500">
        Connect any remote MCP server by URL. (For Gmail, Slack and similar, use the Pipedream
        connector above instead of adding a URL here.)
      </p>

      <label className="block">
        <span className="mb-1 block text-sm font-medium text-stone-700">Name</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. My Gmail (Zapier)"
          className={inputCls}
        />
      </label>

      <label className="block">
        <span className="mb-1 block text-sm font-medium text-stone-700">Server URL</span>
        <div className="relative">
          <Link2 className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://…/mcp"
            className={cn(inputCls, 'pl-8')}
          />
        </div>
      </label>

      <div>
        <span className="mb-1.5 block text-sm font-medium text-stone-700">Authentication</span>
        <div className="grid grid-cols-3 gap-2">
          {AUTH_OPTIONS.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => setAuth(o.id)}
              className={cn(
                'rounded-lg border px-2.5 py-2 text-left transition',
                auth === o.id
                  ? 'border-stone-800 bg-stone-800 text-stone-50'
                  : 'border-stone-200 bg-white text-stone-600 hover:border-stone-300',
              )}
            >
              <div className="text-sm font-medium">{o.label}</div>
              <div className={cn('mt-0.5 text-[11px]', auth === o.id ? 'text-stone-300' : 'text-stone-400')}>
                {o.hint}
              </div>
            </button>
          ))}
        </div>
      </div>

      {auth === 'bearer' && (
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-stone-700">API token</span>
          <div className="relative">
            <KeyRound className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
            <input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Bearer token"
              className={cn(inputCls, 'pl-8')}
            />
          </div>
        </label>
      )}

      {error && (
        <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>
      )}

      <div className="flex items-center justify-end gap-2 border-t border-stone-200 pt-4">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg px-3 py-2 text-sm font-medium text-stone-600 transition hover:bg-stone-200/70"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => void submit()}
          disabled={!canSubmit || busy}
          className="inline-flex items-center gap-2 rounded-lg bg-stone-800 px-4 py-2 text-sm font-medium text-stone-50 transition enabled:hover:bg-stone-700 disabled:opacity-40"
        >
          {busy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Adding…
            </>
          ) : (
            'Add server'
          )}
        </button>
      </div>

      <p className="text-xs text-stone-400">
        {auth === 'oauth'
          ? 'After adding, open it and click Connect to authorize. OAuth works with servers that support dynamic client registration.'
          : 'We’ll connect once to verify the server and list its tools.'}
      </p>
    </div>
  )
}
