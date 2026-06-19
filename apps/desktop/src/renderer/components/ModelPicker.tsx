import { useEffect, useState } from 'react'
import { Check, ChevronDown, Eye, Loader2, Sparkles, Store, Wrench } from 'lucide-react'
import type { CatalogModel } from '@renegade/types'
import { cn, StatusDot } from '@renegade/ui'
import { useApi } from '../lib/hooks.js'
import { useAppStore } from '../lib/store.js'
import { friendlyModel } from '../lib/modelName.js'
import { ModelLogo } from '../lib/modelLogo.js'

// Capability → small colored icon badge (tools / vision / reasoning).
const CAP_ICON: Record<string, { Icon: typeof Wrench; cls: string; title: string }> = {
  tools: { Icon: Wrench, cls: 'bg-emerald-50 text-emerald-600', title: 'Tool calling' },
  vision: { Icon: Eye, cls: 'bg-blue-50 text-blue-600', title: 'Vision' },
  thinking: { Icon: Sparkles, cls: 'bg-violet-50 text-violet-600', title: 'Reasoning' },
}
const CAP_ORDER = ['tools', 'vision', 'thinking']

function CapIcons({ caps }: { caps: string[] }) {
  const shown = CAP_ORDER.filter((c) => caps.includes(c))
  if (shown.length === 0) return null
  return (
    <span className="flex shrink-0 items-center gap-1">
      {shown.map((c) => {
        const { Icon, cls, title } = CAP_ICON[c]!
        return (
          <span
            key={c}
            title={title}
            className={cn('flex h-[18px] w-[18px] items-center justify-center rounded-md', cls)}
          >
            <Icon className="h-3 w-3" />
          </span>
        )
      })}
    </span>
  )
}

export function ModelPicker() {
  const localModels = useAppStore((s) => s.localModels)
  const selected = useAppStore((s) => s.selectedModel)
  const setSelected = useAppStore((s) => s.setSelectedModel)
  const setStoreOpen = useAppStore((s) => s.setStoreOpen)
  const ollama = useAppStore((s) => s.ollama)
  const loadingModel = useAppStore((s) => s.loadingModel)
  const [open, setOpen] = useState(false)

  // Per-model capabilities come from the curated catalog (same source the model
  // store uses for its badges). Fetched once; matched by name (tolerating :latest).
  const api = useApi()
  const [caps, setCaps] = useState<Record<string, string[]>>({})
  useEffect(() => {
    if (!api) return
    void api
      .catalog()
      .then((cat: CatalogModel[]) => {
        const map: Record<string, string[]> = {}
        for (const m of cat) map[m.name] = m.capabilities
        setCaps(map)
      })
      .catch(() => undefined)
  }, [api])
  const capsFor = (name: string) => caps[name] ?? caps[name.replace(/:latest$/, '')] ?? []

  const selectedMeta = localModels.find((m) => m.name === selected?.model)
  const label = selected ? friendlyModel(selected.model, selectedMeta?.parameterSize).name : 'No model'
  const running = ollama.state === 'running' || ollama.state === 'external'
  // The selected model is being warmed into memory (preload in flight).
  const loading = !!selected && loadingModel === selected.model

  return (
    <div className="relative app-no-drag">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm text-stone-600 transition hover:bg-stone-200/60"
      >
        <StatusDot tone={running ? 'ok' : 'idle'} />
        <span className="max-w-[220px] truncate font-medium" title={selected?.model}>
          {label}
        </span>
        {loading && (
          <span className="flex items-center gap-1 text-xs text-stone-400" title="Loading model into memory…">
            <Loader2 className="h-3 w-3 animate-spin" />
            loading…
          </span>
        )}
        <ChevronDown className="h-4 w-4 text-stone-400" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute left-0 z-20 mt-1 max-h-[60vh] w-80 overflow-auto rounded-xl border border-stone-200 bg-white p-1.5 shadow-lg">
            <div className="px-2 py-1.5 text-xs font-medium uppercase tracking-wide text-stone-400">
              Local models
            </div>
            {localModels.length === 0 && (
              <div className="px-2 py-2 text-sm text-stone-400">
                No models installed yet.
              </div>
            )}
            {localModels.map((m) => {
              const active = selected?.provider === 'ollama' && selected.model === m.name
              const friendly = friendlyModel(m.name, m.parameterSize)
              return (
                <button
                  key={m.name}
                  type="button"
                  onClick={() => {
                    setSelected({ provider: 'ollama', model: m.name })
                    setOpen(false)
                  }}
                  className={cn(
                    'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition hover:bg-stone-100',
                    active && 'bg-stone-100',
                  )}
                >
                  <ModelLogo name={m.name} size={16} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-stone-700">{friendly.name}</span>
                    <span className="block truncate font-mono text-[11px] text-stone-400">
                      {friendly.subtext}
                    </span>
                  </span>
                  <CapIcons caps={capsFor(m.name)} />
                  {active && <Check className="h-4 w-4 shrink-0 text-emerald-600" />}
                </button>
              )
            })}
            <div className="my-1 border-t border-stone-100" />
            <button
              type="button"
              onClick={() => {
                setStoreOpen(true)
                setOpen(false)
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm text-stone-600 transition hover:bg-stone-100"
            >
              <Store className="h-4 w-4 shrink-0 text-stone-400" />
              Browse &amp; install models…
            </button>
          </div>
        </>
      )}
    </div>
  )
}
