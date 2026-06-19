import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ExternalLink,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Search,
  ShieldCheck,
} from 'lucide-react'
import { cn } from '@renegade/ui'
import { useApi, useRefreshLocalModels } from '../lib/hooks.js'
import { useAppStore } from '../lib/store.js'
import { ModelLogo, SIGMO_MODEL } from '../lib/modelLogo.js'

// Curated onboarding picks, shown as a uniform list. Sigmo is Sigmoidal's own
// model (the recommended default) — it just gets a badge; none are required.
const SIGMO = SIGMO_MODEL
const MODELS = [
  {
    name: SIGMO,
    label: 'Sigmo',
    size: 'Medium',
    gb: 9.3,
    blurb: "Sigmoidal's own reasoning model — our pick for most tasks.",
    recommended: true,
  },
  { name: 'llama3.1:8b', label: 'Llama 3.1', size: 'Medium', gb: 4.9, blurb: "Meta's reliable workhorse." },
  { name: 'deepseek-r1:8b', label: 'DeepSeek-R1', size: 'Medium', gb: 5.2, blurb: 'Shows its reasoning.' },
]

type Step = 'welcome' | 'ollama' | 'models' | 'search' | 'done'
const ORDER: Step[] = ['welcome', 'ollama', 'models', 'search', 'done']

export function Onboarding({ onDone }: { onDone: () => void }) {
  const ollama = useAppStore((s) => s.ollama)
  const ollamaReady = ollama.state === 'running' || ollama.state === 'external'
  // Already have Ollama? Skip that step entirely (no click-through).
  const skip = (s: Step) => s === 'ollama' && ollamaReady

  const [step, setStep] = useState<Step>('welcome')
  const idx = ORDER.indexOf(step)
  const advance = (dir: 1 | -1) => {
    let i = idx + dir
    while (i > 0 && i < ORDER.length - 1 && skip(ORDER[i]!)) i += dir
    setStep(ORDER[Math.max(0, Math.min(ORDER.length - 1, i))]!)
  }
  const next = () => advance(1)
  const back = () => advance(-1)

  const visible = ORDER.filter((s) => !skip(s))
  const activeVis = visible.indexOf(step)

  return (
    <div className="flex flex-1 flex-col overflow-y-auto">
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col px-6 py-10">
        <div className="mb-10 flex justify-center gap-1.5">
          {visible.map((s, i) => (
            <span
              key={s}
              className={cn(
                'h-1.5 rounded-full transition-all',
                i === activeVis
                  ? 'w-6 bg-stone-700'
                  : i < activeVis
                    ? 'w-1.5 bg-stone-400'
                    : 'w-1.5 bg-stone-300',
              )}
            />
          ))}
        </div>
        {/* keyed so each step remounts and replays the fade-in */}
        <div key={step} className="rg-step-fade flex flex-1 flex-col">
          {step === 'welcome' && <Welcome onNext={next} />}
          {step === 'ollama' && <OllamaStep onNext={next} onBack={back} />}
          {step === 'models' && <ModelsStep onNext={next} onBack={back} />}
          {step === 'search' && <SearchStep onNext={next} onBack={back} />}
          {step === 'done' && <DoneStep onFinish={onDone} onBack={back} />}
        </div>
      </div>
    </div>
  )
}

/* — shared bits — */

function Primary({
  children,
  onClick,
  disabled,
}: {
  children: React.ReactNode
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center justify-center gap-2 rounded-full bg-stone-800 px-5 py-2.5 text-sm font-medium text-stone-50 transition enabled:hover:bg-stone-700 disabled:opacity-50"
    >
      {children}
    </button>
  )
}

function Nav({
  onBack,
  onNext,
  nextLabel = 'Continue',
  nextDisabled,
}: {
  onBack?: () => void
  onNext: () => void
  nextLabel?: string
  nextDisabled?: boolean
}) {
  return (
    <div className="mt-8 flex items-center justify-between">
      {onBack ? (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm text-stone-400 transition hover:text-stone-600"
        >
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
      ) : (
        <span />
      )}
      <Primary onClick={onNext} disabled={nextDisabled}>
        {nextLabel} <ArrowRight className="h-4 w-4" />
      </Primary>
    </div>
  )
}

function ReadyRow({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
      <Check className="h-4 w-4" /> {text}
    </div>
  )
}

function StepHead({
  icon,
  title,
  desc,
}: {
  icon: React.ReactNode
  title: string
  desc: string
}) {
  return (
    <div className="mb-6 text-center">
      <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-stone-100 text-stone-500">
        {icon}
      </div>
      <h2 className="font-serif text-2xl font-medium text-stone-800">{title}</h2>
      <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-stone-500">{desc}</p>
    </div>
  )
}

/* — steps — */

function Welcome({ onNext }: { onNext: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center text-center">
      <h1 className="font-serif text-5xl font-medium tracking-tight text-stone-800">
        Welcome to Renegade
      </h1>
      <p className="mt-5 max-w-lg font-serif text-lg leading-relaxed text-stone-600">
        Powerful AI that runs <em>on your own machine</em> — free for everyone, fully private, with
        no account and no kill-switch. Your conversations and models never leave your computer.
      </p>
      <p className="mt-6 text-sm text-stone-500">Before we begin, I need to ask a few questions.</p>
      <div className="mt-8">
        <Primary onClick={onNext}>
          Let&rsquo;s go <ArrowRight className="h-4 w-4" />
        </Primary>
      </div>
    </div>
  )
}

function OllamaStep({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  const api = useApi()
  const ollama = useAppStore((s) => s.ollama)
  const [installing, setInstalling] = useState(false)
  const ready = ollama.state === 'running' || ollama.state === 'external'
  const busy = installing || ollama.state === 'downloading' || ollama.state === 'starting'

  // Once it's ready (e.g. install just finished), move on automatically.
  useEffect(() => {
    if (ready) onNext()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])

  async function install() {
    if (!api) return
    setInstalling(true)
    try {
      await api.installOllama((s) => useAppStore.getState().setOllama(s))
    } catch (err) {
      // installOllama rejects on a non-200 / dropped stream — surface it (the
      // 'error' state renders below the step) instead of failing silently.
      useAppStore
        .getState()
        .setOllama({ state: 'error', message: err instanceof Error ? err.message : String(err) })
    } finally {
      setInstalling(false)
    }
  }

  // "Continue" installs Ollama (button shows "Downloading…/Starting…"); the
  // ready-effect above advances once it's up. Nothing to install → advance.
  function continueStep() {
    if (busy) return
    if (ready) onNext()
    else void install()
  }

  return (
    <div className="flex flex-1 flex-col">
      <StepHead
        icon={<ShieldCheck className="h-6 w-6" />}
        title="Set up the local AI engine"
        desc="Renegade runs models locally with Ollama, a small open-source engine. Hit Continue to download and install it (~140 MB) — no terminal, no account, and it stays on your Mac."
      />

      {ollama.state === 'downloading' && (
        <div className="mt-2">
          <div className="mb-1 flex items-center justify-between text-xs text-stone-500">
            <span>Downloading Ollama…</span>
            <span className="tabular-nums">{ollama.downloadPercent ?? 0}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
            <div
              className="h-full bg-emerald-500 transition-all"
              style={{ width: `${ollama.downloadPercent ?? 0}%` }}
            />
          </div>
        </div>
      )}
      {ollama.state === 'error' && <p className="mt-3 text-xs text-rose-600">{ollama.message}</p>}

      <div className="mt-8 flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          disabled={busy}
          className="inline-flex items-center gap-1.5 text-sm text-stone-400 transition hover:text-stone-600 disabled:opacity-40"
        >
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
        <Primary onClick={continueStep} disabled={busy}>
          {busy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              {ollama.state === 'downloading'
                ? 'Downloading…'
                : ollama.state === 'starting'
                  ? 'Starting…'
                  : 'Preparing…'}
            </>
          ) : (
            <>
              Continue <ArrowRight className="h-4 w-4" />
            </>
          )}
        </Primary>
      </div>
    </div>
  )
}

function ModelsStep({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  const api = useApi()
  const refresh = useRefreshLocalModels()
  const localModels = useAppStore((s) => s.localModels)
  const setSelected = useAppStore((s) => s.setSelectedModel)
  const ollama = useAppStore((s) => s.ollama)
  const installed = (name: string) => localModels.some((m) => m.name === name)

  // Nothing pre-ticked — the user chooses what to install (Sigmo still carries
  // the "Recommended" badge to nudge the pick).
  const [picked, setPicked] = useState<Record<string, boolean>>({})
  const [current, setCurrent] = useState<string | null>(null)
  const [status, setStatus] = useState('')
  const [bytes, setBytes] = useState(0) // cumulative downloaded bytes for the current model
  const [speed, setSpeed] = useState(0) // bytes/sec, smoothed
  const [failed, setFailed] = useState<Record<string, string>>({})
  const abortRef = useRef<AbortController | null>(null) // cancel an in-flight pull

  const downloading = current !== null
  // A pull can trigger the daemon to (down)load + start the Ollama engine itself
  // (a fresh machine: minutes). Show THAT progress instead of a frozen 0% model
  // bar — the engine's download% arrives over the /api/events stream.
  const engineBusy =
    downloading && (ollama.state === 'downloading' || ollama.state === 'starting')
  const wanted = MODELS.filter((m) => picked[m.name] && !installed(m.name)).map((m) => m.name)
  const curModel = MODELS.find((m) => m.name === current)
  const totalBytes = (curModel?.gb ?? 0) * 1e9
  const dlGB = Math.min(bytes / 1e9, curModel?.gb ?? Infinity)
  const pct = totalBytes > 0 ? Math.min(100, Math.round((bytes / totalBytes) * 100)) : 0
  const mbps = speed / 1e6
  const labelOf = (n: string) => {
    const m = MODELS.find((x) => x.name === n)
    return m ? `${m.label} (${m.size})` : n
  }

  async function download() {
    if (!api || downloading || wanted.length === 0) return
    const controller = new AbortController()
    abortRef.current = controller
    for (const name of wanted) {
      if (controller.signal.aborted) break
      setCurrent(name)
      setStatus('starting…')
      setBytes(0)
      setSpeed(0)
      // Ollama streams per-LAYER progress; sum the latest `completed` per digest
      // for a cumulative byte count, and EMA the delta for a live download speed.
      const seen = new Map<string, number>()
      let lastBytes = 0
      let lastTime = performance.now()
      let sp = 0
      let pullError: string | undefined
      try {
        setFailed((f) => {
          if (!f[name]) return f
          const { [name]: _drop, ...rest } = f
          return rest
        })
        await api.pullModel(name, (p) => {
          // A failed pull arrives as an error FRAME, and the SSE stream still
          // ends cleanly — so pullModel resolves without throwing. We have to
          // inspect the frame here; relying on a thrown error swallows it.
          if (p.error || p.status === 'error') {
            pullError = p.error || 'Download failed.'
            return
          }
          setStatus(p.status)
          if (p.digest && p.completed != null) seen.set(p.digest, p.completed)
          let dl = 0
          for (const v of seen.values()) dl += v
          setBytes(dl)
          const now = performance.now()
          const dt = (now - lastTime) / 1000
          if (dt >= 0.4 && dl >= lastBytes) {
            const inst = (dl - lastBytes) / dt
            sp = sp ? sp * 0.6 + inst * 0.4 : inst
            lastBytes = dl
            lastTime = now
            setSpeed(sp)
          }
        }, controller.signal)
      } catch (err) {
        // A user cancellation (abort) stops the run quietly; anything else is a
        // real transport failure (daemon or Ollama unreachable, etc.).
        if (controller.signal.aborted) break
        pullError = err instanceof Error ? err.message : String(err)
      } finally {
        // Refresh either way so a partial/successful pull updates the list.
        await refresh()
      }
      // Surface the real reason on the row — unless it actually landed.
      if (pullError) {
        const reason = pullError
        const landed = useAppStore.getState().localModels.some((m) => m.name === name)
        if (!landed) setFailed((f) => ({ ...f, [name]: reason }))
      }
    }
    abortRef.current = null
    setCurrent(null)
    setBytes(0)
    setSpeed(0)
    if (controller.signal.aborted) return // cancelled — don't auto-select
    // Prefer Sigmo, else the first model we now have — read FRESH post-pull state.
    const have = (n: string) => useAppStore.getState().localModels.some((m) => m.name === n)
    const pick = have(SIGMO) ? SIGMO : MODELS.map((m) => m.name).find(have)
    if (pick) setSelected({ provider: 'ollama', model: pick })
  }

  // "Continue" downloads any selected models, then STAYS so the rows visibly flip
  // to "Installed" (advancing immediately would unmount this step before the
  // update shows). With nothing pending, it advances.
  async function continueStep() {
    if (downloading) return
    if (wanted.length === 0) {
      onNext()
      return
    }
    await download()
  }

  return (
    <div className="flex flex-1 flex-col">
      <StepHead
        icon={<ArrowRight className="h-6 w-6" />}
        title="Download a model"
        desc="Local AI runs models right on your computer — they download once, then work offline. Sigmo (Medium) is our pick for most tasks, but choose any you like (or none) — you can add more later."
      />

      <div className="space-y-2">
        {MODELS.map((m) => {
          const done = installed(m.name)
          return (
            <label
              key={m.name}
              className={cn(
                'flex cursor-pointer items-center gap-3 rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-sm transition hover:border-stone-300',
                done && 'opacity-60',
              )}
            >
              <input
                type="checkbox"
                className="h-4 w-4 accent-stone-700"
                checked={done || !!picked[m.name]}
                disabled={done || downloading}
                onChange={(ev) => setPicked((x) => ({ ...x, [m.name]: ev.target.checked }))}
              />
              <ModelLogo name={m.name} size={20} />
              <span className="min-w-0 flex-1">
                <span className="font-medium text-stone-700">
                  {m.label} <span className="text-stone-400">({m.size})</span>
                </span>
                {m.recommended && (
                  <span className="ml-2 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                    Recommended
                  </span>
                )}
                <span className="mt-0.5 block text-xs text-stone-400">{m.blurb}</span>
                {failed[m.name] && (
                  <span className="mt-1 block break-words text-xs text-rose-600">
                    Couldn’t download: {failed[m.name]} — re-tick and Continue to retry.
                  </span>
                )}
              </span>
              {done ? (
                <span className="flex items-center gap-1 whitespace-nowrap text-xs text-emerald-600">
                  <Check className="h-3.5 w-3.5" /> Installed
                </span>
              ) : current === m.name ? (
                <span className="whitespace-nowrap text-xs tabular-nums text-stone-500">
                  {dlGB.toFixed(1)} / {m.gb} GB
                </span>
              ) : (
                <span className="whitespace-nowrap text-xs text-stone-400">{m.gb} GB</span>
              )}
            </label>
          )
        })}
      </div>

      {downloading &&
        (engineBusy ? (
          <div className="mt-4">
            <div className="mb-1 flex items-center justify-between text-xs text-stone-500">
              <span>Setting up the local AI engine…</span>
              <span className="tabular-nums">
                {ollama.state === 'downloading' ? `${ollama.downloadPercent ?? 0}%` : 'starting…'}
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
              <div
                className="h-full bg-emerald-500 transition-all"
                style={{
                  width: `${ollama.state === 'downloading' ? (ollama.downloadPercent ?? 0) : 100}%`,
                }}
              />
            </div>
          </div>
        ) : (
          <div className="mt-4">
            <div className="mb-1 flex items-center justify-between text-xs text-stone-500">
              <span>
                Downloading {labelOf(current!)} · {status}
              </span>
              <span className="tabular-nums">
                {mbps > 0 ? `${mbps.toFixed(1)} MB/s · ` : ''}
                {pct}%
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
              <div className="h-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
            </div>
          </div>
        ))}

      <div className="mt-8 flex items-center justify-between">
        {downloading ? (
          // While downloading, "Back" would trap the user — offer Cancel instead.
          <button
            type="button"
            onClick={() => abortRef.current?.abort()}
            className="inline-flex items-center gap-1.5 text-sm text-stone-500 transition hover:text-stone-700"
          >
            Cancel
          </button>
        ) : (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm text-stone-400 transition hover:text-stone-600"
          >
            <ArrowLeft className="h-4 w-4" /> Back
          </button>
        )}
        <Primary onClick={continueStep} disabled={downloading}>
          {downloading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Downloading…
            </>
          ) : (
            <>
              Continue <ArrowRight className="h-4 w-4" />
            </>
          )}
        </Primary>
      </div>
    </div>
  )
}

function SearchStep({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  const api = useApi()
  const [provider, setProvider] = useState<'exa' | 'tavily'>('exa')
  const [key, setKey] = useState('')
  const [saved, setSaved] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [confirming, setConfirming] = useState(false)

  const meta = {
    exa: { label: 'Exa', url: 'https://dashboard.exa.ai/api-keys' },
    tavily: { label: 'Tavily', url: 'https://app.tavily.com' },
  } as const

  // If the user already saved an Exa/Tavily key (e.g. on a prior run), detect it
  // up front and show it as connected instead of asking for a key again.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      if (!window.renegade) return
      for (const p of ['exa', 'tavily'] as const) {
        try {
          if (await window.renegade.hasSecret(p)) {
            if (cancelled) return
            setProvider(p)
            setSaved(meta[p].label)
            return
          }
        } catch {
          /* ignore — fall back to the key-entry UI */
        }
      }
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function save() {
    const k = key.trim()
    if (!k || !window.renegade || !api) return
    setSaving(true)
    try {
      await window.renegade.setSecret(provider, k)
      // give the daemon a moment to receive the pushed secret, then enable
      await new Promise((r) => setTimeout(r, 200))
      await api.setIntegration(provider, { enabled: true })
      setSaved(meta[provider].label)
      setKey('')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-1 flex-col">
      <StepHead
        icon={<Search className="h-6 w-6" />}
        title="Give your AI web search"
        desc="Local models can't see today's web on their own. Connect Exa or Tavily so your AI can search the live web during a chat — it makes answers far more powerful and up to date. A key is free and takes about a minute. (You can also add it later in Integrations.)"
      />

      <div className="rounded-xl border border-stone-200 bg-white p-4">
        <div className="mb-3 flex gap-2">
          {(['exa', 'tavily'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setProvider(p)}
              className={cn(
                'rounded-lg px-3 py-1.5 text-sm font-medium transition',
                provider === p
                  ? 'bg-stone-800 text-stone-50'
                  : 'bg-stone-100 text-stone-600 hover:bg-stone-200',
              )}
            >
              {meta[p].label}
            </button>
          ))}
        </div>

        <p className="mb-2 text-xs text-stone-500">
          Get a free API key at{' '}
          <a
            href={meta[provider].url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-0.5 text-blue-600 hover:underline"
          >
            {meta[provider].url.replace('https://', '')} <ExternalLink className="h-3 w-3" />
          </a>
          , then paste it below.
        </p>

        {saved ? (
          <ReadyRow text={`${saved} connected — web search is on`} />
        ) : (
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <KeyRound className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
              <input
                type="password"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void save()}
                placeholder={`${meta[provider].label} API key`}
                className="w-full rounded-lg border border-stone-300 bg-white py-1.5 pl-8 pr-2 text-sm outline-none focus:border-stone-400"
              />
            </div>
            <button
              type="button"
              onClick={() => void save()}
              disabled={!key.trim() || saving}
              className="rounded-lg bg-stone-800 px-3 py-1.5 text-sm font-medium text-stone-50 transition enabled:hover:bg-stone-700 disabled:opacity-40"
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        )}
      </div>

      {saved ? (
        <Nav onBack={onBack} onNext={onNext} nextLabel="Continue" />
      ) : (
        <div className="mt-8 flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm text-stone-400 transition hover:text-stone-600"
          >
            <ArrowLeft className="h-4 w-4" /> Back
          </button>
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="text-sm font-medium text-stone-500 transition hover:text-stone-700"
          >
            Skip for now
          </button>
        </div>
      )}

      {/* Skip confirmation — a pop-up dialog. Portaled to <body> so it escapes
          the step's transformed (.rg-step-fade) ancestor; otherwise `fixed`
          would be contained to the narrow step column, not the viewport. */}
      {confirming &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-6 backdrop-blur-sm"
            onClick={() => setConfirming(false)}
          >
          <div
            className="w-full max-w-sm rounded-2xl bg-stone-50 p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-serif text-xl font-medium text-stone-800">Are you sure?</h3>
            <p className="mt-2 text-sm leading-relaxed text-stone-600">
              Web search makes the models much more powerful with up-to-date information. Setting up
              an API key is free and only takes a minute.
            </p>
            <div className="mt-6 flex items-center justify-end gap-4">
              <button
                type="button"
                onClick={onNext}
                className="text-sm text-stone-500 transition hover:text-stone-700"
              >
                Skip anyway
              </button>
              <Primary onClick={() => setConfirming(false)}>Set up a key</Primary>
            </div>
          </div>
        </div>,
          document.body,
        )}
    </div>
  )
}

function DoneStep({ onFinish, onBack }: { onFinish: () => void; onBack: () => void }) {
  const api = useApi()
  const [email, setEmail] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())

  // "Continue" subscribes (then finishes); "Skip for now" just finishes.
  async function subscribe() {
    if (!valid || !api || submitting) return
    setSubmitting(true)
    setError(null)
    try {
      await api.newsletterSignup(email.trim())
      onFinish()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Signup failed — please try again.')
      setSubmitting(false)
    }
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center text-center">
      <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
        <Check className="h-8 w-8" />
      </div>
      <h1 className="font-serif text-4xl font-medium tracking-tight text-stone-800">
        You&rsquo;re all set
      </h1>
      <p className="mt-3 max-w-md font-serif text-lg leading-relaxed text-stone-600">
        That&rsquo;s all! You can start exploring the world of free and private AI.
      </p>

      <div className="mt-8 w-full max-w-sm rounded-xl border border-stone-200 bg-white p-4 text-left">
        <div className="flex items-center gap-2 text-sm font-medium text-stone-700">
          <Mail className="h-4 w-4 text-stone-400" />
          Sign up for our newsletter <span className="font-normal text-stone-400">(optional)</span>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-stone-500">
          Occasional updates on Renegade — new models, features, and releases. No spam.
        </p>
        <input
          type="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value)
            setError(null)
          }}
          onKeyDown={(e) => e.key === 'Enter' && void subscribe()}
          placeholder="you@example.com"
          className="mt-3 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-stone-400"
        />
        {error && <p className="mt-1.5 text-xs text-rose-600">{error}</p>}
      </div>

      <p className="mt-4 flex items-center gap-1.5 text-xs text-stone-400">
        <Lock className="h-3.5 w-3.5" /> Everything runs locally, on your machine.
      </p>

      <div className="mt-6 flex items-center gap-4">
        <button
          type="button"
          onClick={onBack}
          disabled={submitting}
          className="inline-flex items-center gap-1.5 text-sm text-stone-400 transition hover:text-stone-600 disabled:opacity-40"
        >
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
        <button
          type="button"
          onClick={onFinish}
          className="text-sm font-medium text-stone-500 transition hover:text-stone-700"
        >
          Skip for now
        </button>
        <Primary onClick={() => void subscribe()} disabled={!valid || submitting}>
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Signing up…
            </>
          ) : (
            <>
              Continue <ArrowRight className="h-4 w-4" />
            </>
          )}
        </Primary>
      </div>
    </div>
  )
}
