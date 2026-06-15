import { useEffect, useMemo, useState } from 'react'
import { Check, Download, Search, Trash2, X } from 'lucide-react'
import type { CatalogModel, LoadedModel } from '@renegade/types'
import { cn } from '@renegade/ui'
import { useAppStore } from '../lib/store.js'
import { useApi, useModelActions } from '../lib/hooks.js'
import { parseModelInput } from '../lib/modelInput.js'
import { friendlyModel } from '../lib/modelName.js'
import { ModelLogo } from '../lib/modelLogo.js'

const CAP_STYLE: Record<string, string> = {
  tools: 'bg-blue-50 text-blue-700',
  vision: 'bg-purple-50 text-purple-700',
  thinking: 'bg-amber-50 text-amber-700',
  embedding: 'bg-teal-50 text-teal-700',
}
const CAP_LABEL: Record<string, string> = {
  tools: 'tools',
  vision: 'vision',
  thinking: 'reasoning',
  embedding: 'embedding',
}

type Filter = 'all' | 'recommended' | 'tools' | 'vision' | 'thinking' | 'custom'
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'recommended', label: 'Recommended' },
  { key: 'tools', label: 'Tools' },
  { key: 'vision', label: 'Vision' },
  { key: 'thinking', label: 'Reasoning' },
]

/** Bytes → a compact size label (the catalog uses sizeLabel; local models give bytes). */
function formatSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return ''
  const gb = bytes / 1e9
  return gb >= 1 ? `${gb.toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`
}

function CapBadges({ caps }: { caps: string[] }) {
  return (
    <>
      {caps.map((c) => (
        <span
          key={c}
          className={cn('rounded px-1.5 py-0.5 text-[10px] font-medium', CAP_STYLE[c] ?? 'bg-stone-100 text-stone-600')}
        >
          {CAP_LABEL[c] ?? c}
        </span>
      ))}
    </>
  )
}

function fmtSpeed(bytesPerSec?: number): string {
  if (!bytesPerSec || bytesPerSec <= 0) return ''
  const mb = bytesPerSec / 1e6
  return mb >= 1 ? `${mb.toFixed(1)} MB/s` : `${Math.max(1, Math.round(bytesPerSec / 1e3))} KB/s`
}

function PullBar({ name }: { name: string }) {
  const pull = useAppStore((s) => s.pulls[name])
  if (!pull) return null
  if (pull.error) {
    return <p className="mt-1 text-[11px] text-rose-600">{pull.error}</p>
  }
  const speed = fmtSpeed(pull.speed)
  return (
    <div className="mt-2">
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
        <div className="h-full bg-emerald-500 transition-all" style={{ width: `${pull.percent}%` }} />
      </div>
      <span className="mt-1 block text-[11px] text-stone-400">
        {pull.status}
        {pull.percent > 0 && pull.percent < 100 ? ` · ${pull.percent}%` : ''}
        {speed ? ` · ${speed}` : ''}
      </span>
    </div>
  )
}

export function ModelStore() {
  const api = useApi()
  const open = useAppStore((s) => s.storeOpen)
  const setOpen = useAppStore((s) => s.setStoreOpen)
  const localModels = useAppStore((s) => s.localModels)
  const pulls = useAppStore((s) => s.pulls)
  const { pull, cancel, remove } = useModelActions()

  const [catalog, setCatalog] = useState<CatalogModel[]>([])
  const [loaded, setLoaded] = useState<LoadedModel[]>([])
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [custom, setCustom] = useState('')

  // Fetch catalog/installed/loaded when the store opens. localModels stays
  // fresh via useModelActions.pull() → refresh() after a pull completes.
  useEffect(() => {
    if (!open || !api) return
    void api.catalog().then(setCatalog).catch(() => undefined)
    void api.localModels().then((m) => useAppStore.getState().setLocalModels(m)).catch(() => undefined)
    void api.loadedModels().then(setLoaded).catch(() => undefined)
  }, [open, api])

  const localNames = useMemo(() => new Set(localModels.map((m) => m.name)), [localModels])
  const loadedNames = useMemo(() => new Set(loaded.map((m) => m.name)), [loaded])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return catalog.filter((m) => {
      // Embedding models aren't chat models — they're reserved for future
      // RAG/memory and have no place in the chat-model store.
      if (m.capabilities.includes('embedding')) return false
      if (filter === 'recommended' && !m.recommended) return false
      if (filter !== 'all' && filter !== 'recommended' && !m.capabilities.includes(filter)) return false
      if (!q) return true
      return (
        m.name.toLowerCase().includes(q) ||
        m.displayName.toLowerCase().includes(q) ||
        (m.family ?? '').toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q)
      )
    })
  }, [catalog, filter, search])

  // "Custom" = locally-installed models the user pulled that aren't in the
  // curated catalog (e.g. hf.co/… or quant-suffixed names).
  const catalogNames = useMemo(() => new Set(catalog.map((c) => c.name)), [catalog])
  const customModels = useMemo(() => {
    // Ollama appends ":latest" when a catalog model is pulled tagless (e.g.
    // nomic-embed-text → nomic-embed-text:latest), so normalize before matching.
    const cataloged = (name: string) =>
      catalogNames.has(name) || catalogNames.has(name.replace(/:latest$/, ''))
    return localModels.filter((m) => !cataloged(m.name))
  }, [localModels, catalogNames])
  const customFiltered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return customModels
    return customModels.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        friendlyModel(m.name, m.parameterSize).name.toLowerCase().includes(q),
    )
  }, [customModels, search])

  const parsed = parseModelInput(custom)

  // One card for a user-added model: logo, friendly + raw name, size, Remove.
  const renderCustomGrid = () => (
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
      {customFiltered.map((m) => (
        <div
          key={m.name}
          className="rounded-xl border border-stone-200 bg-white p-3.5 transition hover:border-stone-300"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <ModelLogo name={m.name} size={18} />
                <span className="truncate font-medium text-stone-800">
                  {friendlyModel(m.name, m.parameterSize).name}
                </span>
                {loadedNames.has(m.name) && (
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500"
                    title="Loaded in memory"
                  />
                )}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1">
                <span className="font-mono text-[11px] text-stone-400">
                  {friendlyModel(m.name, m.parameterSize).subtext}
                </span>
                {formatSize(m.size) && (
                  <>
                    <span className="text-[11px] text-stone-300">·</span>
                    <span className="text-[11px] text-stone-400">{formatSize(m.size)}</span>
                  </>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void remove(m.name)}
              className="flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-stone-500 transition hover:bg-rose-50 hover:text-rose-600"
            >
              <Trash2 className="h-3.5 w-3.5" /> Remove
            </button>
          </div>
          <p className="mt-1.5 flex items-center gap-1 text-[11px] text-emerald-600">
            <Check className="h-3 w-3" /> Installed
          </p>
        </div>
      ))}
    </div>
  )

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-6 backdrop-blur-sm"
      onClick={() => setOpen(false)}
    >
      <div
        className="flex max-h-[84vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-stone-50 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex shrink-0 items-center justify-between border-b border-stone-200 px-5 py-3.5">
          <h2 className="font-serif text-xl font-medium text-stone-800">Model store</h2>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-200/70 hover:text-stone-600"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        {/* Pull anything by name / hf.co URL */}
        <div className="shrink-0 border-b border-stone-200 px-5 py-3">
          <div className="flex gap-2">
            <input
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && parsed.valid) {
                  void pull(parsed.name)
                  setCustom('')
                }
              }}
              placeholder="Pull any model — e.g. llama3.1:8b or hf.co/user/repo:Q4_K_M"
              className="flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-400"
            />
            <button
              type="button"
              disabled={!parsed.valid}
              onClick={() => {
                void pull(parsed.name)
                setCustom('')
              }}
              className="rounded-lg bg-stone-800 px-4 py-2 text-sm font-medium text-stone-50 transition enabled:hover:bg-stone-700 disabled:opacity-40"
            >
              Pull
            </button>
          </div>
          {custom && parsed.hint && <p className="mt-1.5 text-xs text-stone-500">{parsed.hint}</p>}
          {Object.keys(pulls)
            .filter((n) => !catalog.some((c) => c.name === n))
            .map((n) => (
              <div key={n} className="mt-2">
                <div className="flex items-center justify-between">
                  <span className="truncate text-xs font-medium text-stone-600">{n}</span>
                  {!pulls[n]?.done && (
                    <button
                      type="button"
                      onClick={() => cancel(n)}
                      className="shrink-0 text-xs text-stone-400 transition hover:text-rose-600"
                    >
                      Cancel
                    </button>
                  )}
                </div>
                <PullBar name={n} />
              </div>
            ))}
        </div>

        {/* Search + filters */}
        <div className="flex shrink-0 items-center gap-2 border-b border-stone-200 px-5 py-2.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search models"
              className="w-full rounded-lg border border-transparent bg-stone-200/50 py-1.5 pl-8 pr-2 text-sm outline-none focus:border-stone-300 focus:bg-white"
            />
          </div>
          <div className="flex gap-1">
            {[
              ...FILTERS,
              ...(customModels.length > 0 ? [{ key: 'custom' as Filter, label: 'Custom' }] : []),
            ].map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setFilter(f.key)}
                className={cn(
                  'rounded-full px-2.5 py-1 text-xs font-medium transition',
                  filter === f.key ? 'bg-stone-800 text-stone-50' : 'text-stone-500 hover:bg-stone-200/70',
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {filter === 'custom' ? (
            customFiltered.length > 0 ? (
              renderCustomGrid()
            ) : (
              <p className="py-8 text-center text-sm text-stone-400">
                No custom models yet — pull one with the box above.
              </p>
            )
          ) : (
            <>
              {filter === 'all' && customFiltered.length > 0 && (
                <section className="mb-5">
                  <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-stone-400">
                    Custom · your added models
                  </h3>
                  {renderCustomGrid()}
                </section>
              )}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {filtered.map((m) => {
              const installed = localNames.has(m.name)
              const pulling = pulls[m.name] && !pulls[m.name]!.done
              return (
                <div
                  key={m.name}
                  className="rounded-xl border border-stone-200 bg-white p-3.5 transition hover:border-stone-300"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <ModelLogo name={m.name} size={18} />
                        <span className="truncate font-medium text-stone-800">
                          {friendlyModel(m.name, m.parameterSize).name}
                        </span>
                        {loadedNames.has(m.name) && (
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" title="Loaded in memory" />
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1">
                        <span className="font-mono text-[11px] text-stone-400">
                  {friendlyModel(m.name, m.parameterSize).subtext}
                </span>
                        <span className="text-[11px] text-stone-300">·</span>
                        <span className="text-[11px] text-stone-400">{m.sizeLabel}</span>
                        <CapBadges caps={m.capabilities} />
                      </div>
                    </div>
                    {installed ? (
                      <button
                        type="button"
                        onClick={() => void remove(m.name)}
                        className="flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-stone-500 transition hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Remove
                      </button>
                    ) : pulling ? (
                      <button
                        type="button"
                        onClick={() => cancel(m.name)}
                        className="flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-stone-500 transition hover:bg-rose-50 hover:text-rose-600"
                      >
                        <X className="h-3.5 w-3.5" /> Cancel
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void pull(m.name)}
                        className="flex shrink-0 items-center gap-1 rounded-lg bg-stone-800 px-2.5 py-1 text-xs font-medium text-stone-50 transition hover:bg-stone-700"
                      >
                        <Download className="h-3.5 w-3.5" /> Install
                      </button>
                    )}
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-stone-500">{m.description}</p>
                  {installed && !pulling && (
                    <p className="mt-1.5 flex items-center gap-1 text-[11px] text-emerald-600">
                      <Check className="h-3 w-3" /> Installed
                    </p>
                  )}
                  <PullBar name={m.name} />
                </div>
              )
            })}
              </div>
              {filtered.length === 0 && (
                <p className="py-8 text-center text-sm text-stone-400">No models match.</p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
