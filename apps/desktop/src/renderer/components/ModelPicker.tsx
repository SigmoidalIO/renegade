import { useState } from 'react'
import { Check, ChevronDown, Loader2, Store } from 'lucide-react'
import { cn, StatusDot } from '@renegade/ui'
import { useAppStore } from '../lib/store.js'
import { friendlyModel } from '../lib/modelName.js'
import { ModelLogo } from '../lib/modelLogo.js'

/** How long Ollama keeps a model in memory after the last message. */
const KEEP_ALIVE_OPTIONS = [
  { value: '5m', label: '5 minutes (default)' },
  { value: '30m', label: '30 minutes' },
  { value: '1h', label: '1 hour' },
  { value: '-1', label: 'Until I switch or quit' },
]

export function ModelPicker() {
  const localModels = useAppStore((s) => s.localModels)
  const selected = useAppStore((s) => s.selectedModel)
  const setSelected = useAppStore((s) => s.setSelectedModel)
  const setStoreOpen = useAppStore((s) => s.setStoreOpen)
  const ollama = useAppStore((s) => s.ollama)
  const loadingModel = useAppStore((s) => s.loadingModel)
  const keepAlive = useAppStore((s) => s.keepAlive)
  const setKeepAlive = useAppStore((s) => s.setKeepAlive)
  const [open, setOpen] = useState(false)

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
          <div className="absolute left-0 z-20 mt-1 max-h-[60vh] w-72 overflow-auto rounded-xl border border-stone-200 bg-white p-1.5 shadow-lg">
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

            <div className="my-1 border-t border-stone-100" />
            <div className="px-2 py-1.5">
              <label
                htmlFor="keep-alive"
                className="mb-1 block text-xs font-medium uppercase tracking-wide text-stone-400"
              >
                Keep model in memory
              </label>
              <select
                id="keep-alive"
                value={keepAlive}
                onChange={(e) => setKeepAlive(e.target.value)}
                className="w-full rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-sm text-stone-700 focus:border-stone-300 focus:outline-none"
              >
                {KEEP_ALIVE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] leading-snug text-stone-400">
                Longer keeps replies instant but holds memory. Switching models frees the old one.
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
