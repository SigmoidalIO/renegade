import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  Bell,
  Globe,
  Info,
  Lock,
  Plug,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { cn } from '@renegade/ui'
import { useAppStore } from '../lib/store.js'

/** How long Ollama keeps a model in memory after the last message. */
const KEEP_ALIVE_OPTIONS = [
  { value: '5m', label: '5 minutes (default)' },
  { value: '30m', label: '30 minutes' },
  { value: '1h', label: '1 hour' },
  { value: '-1', label: 'Until I switch or quit' },
]

type Tab = 'general' | 'notifications' | 'updates' | 'about'
const TABS: { key: Tab; label: string; Icon: typeof Bell }[] = [
  { key: 'general', label: 'General', Icon: SlidersHorizontal },
  { key: 'notifications', label: 'Notifications', Icon: Bell },
  { key: 'updates', label: 'Updates', Icon: RefreshCw },
  { key: 'about', label: 'About', Icon: Info },
]

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="mb-1 mt-6 text-xs font-medium uppercase tracking-wide text-stone-400 first:mt-4">
      {children}
    </h3>
  )
}

function Row({
  title,
  desc,
  children,
}: {
  title: string
  desc?: string
  children: React.ReactNode
}) {
  return (
    <div className="flex items-center justify-between gap-6 border-b border-stone-100 py-3 last:border-0">
      <div className="min-w-0">
        <div className="text-sm font-medium text-stone-700">{title}</div>
        {desc && <div className="mt-0.5 text-xs leading-relaxed text-stone-500">{desc}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={cn('relative h-6 w-10 rounded-full transition', on ? 'bg-emerald-500' : 'bg-stone-300')}
    >
      <span
        className={cn(
          'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all',
          on ? 'left-[1.125rem]' : 'left-0.5',
        )}
      />
    </button>
  )
}

function GeneralTab() {
  const keepAlive = useAppStore((s) => s.keepAlive)
  const setKeepAlive = useAppStore((s) => s.setKeepAlive)
  const setOnboardingActive = useAppStore((s) => s.setOnboardingActive)
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen)
  return (
    <div className="max-w-lg">
      <h2 className="font-serif text-2xl font-medium text-stone-800">General</h2>
      <SectionTitle>Models</SectionTitle>
      <Row
        title="Keep models in memory"
        desc="How long a model stays loaded after your last message. Longer keeps replies instant; shorter frees memory sooner."
      >
        <select
          value={keepAlive}
          onChange={(e) => setKeepAlive(e.target.value)}
          className="rounded-lg border border-stone-300 bg-white px-2 py-1.5 text-sm text-stone-700 focus:border-stone-400 focus:outline-none"
        >
          {KEEP_ALIVE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </Row>
      <SectionTitle>Setup</SectionTitle>
      <Row
        title="Run setup again"
        desc="Re-open the welcome flow to install the engine, pick models, or add web search."
      >
        <button
          type="button"
          onClick={() => {
            setSettingsOpen(false)
            setOnboardingActive(true)
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium text-stone-700 transition hover:bg-stone-100"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Restart Setup
        </button>
      </Row>
    </div>
  )
}

function NotificationsTab() {
  const onDownload = useAppStore((s) => s.notifyOnDownload)
  const setOnDownload = useAppStore((s) => s.setNotifyOnDownload)
  const onGeneration = useAppStore((s) => s.notifyOnGenerationComplete)
  const setOnGeneration = useAppStore((s) => s.setNotifyOnGenerationComplete)
  const onInput = useAppStore((s) => s.notifyOnInputRequest)
  const setOnInput = useAppStore((s) => s.setNotifyOnInputRequest)
  const supported = typeof Notification !== 'undefined'
  const [perm, setPerm] = useState<NotificationPermission>(supported ? Notification.permission : 'denied')

  // Each toggle requests OS permission the first time any notification is enabled.
  const toggle = (set: (v: boolean) => void) => async (v: boolean) => {
    if (v && supported && Notification.permission === 'default') {
      try {
        setPerm(await Notification.requestPermission())
      } catch {
        /* ignore — toggle still records the preference */
      }
    }
    set(v)
  }
  const anyOn = onDownload || onGeneration || onInput

  return (
    <div className="max-w-lg">
      <h2 className="font-serif text-2xl font-medium text-stone-800">Notifications</h2>
      <p className="mt-1 text-sm leading-relaxed text-stone-500">
        Renegade only notifies you when its window isn’t focused — step away from a long task
        and get pinged, with no banners while you’re already watching. Click a notification to
        jump back.
      </p>

      <SectionTitle>Chat</SectionTitle>
      <Row
        title="Generation complete"
        desc="When a long response finishes while you’re in another app."
      >
        <Toggle on={onGeneration} onChange={(v) => void toggle(setOnGeneration)(v)} />
      </Row>
      <Row
        title="Input requested"
        desc="When Renegade needs a decision — like approving a tool call."
      >
        <Toggle on={onInput} onChange={(v) => void toggle(setOnInput)(v)} />
      </Row>

      <SectionTitle>Downloads</SectionTitle>
      <Row
        title="Model download finished"
        desc="When a model finishes downloading in the background."
      >
        <Toggle on={onDownload} onChange={(v) => void toggle(setOnDownload)(v)} />
      </Row>

      {anyOn && perm === 'denied' && (
        <p className="mt-3 text-xs leading-relaxed text-amber-600">
          Notifications are blocked at the system level — turn them on for Renegade in System
          Settings → Notifications.
        </p>
      )}
    </div>
  )
}

function UpdatesTab() {
  const autoUpdate = useAppStore((s) => s.autoUpdate)
  const setAutoUpdate = useAppStore((s) => s.setAutoUpdate)
  const status = useAppStore((s) => s.updateStatus)
  const busy = status?.state === 'checking' || status?.state === 'downloading'

  const label = (() => {
    switch (status?.state) {
      case 'checking':
        return 'Checking for updates…'
      case 'available':
        return `Update available${status.version ? ` (${status.version})` : ''} — downloading…`
      case 'downloading':
        return `Downloading update… ${status.percent ?? 0}%`
      case 'downloaded':
        return `Update ready${status.version ? ` (${status.version})` : ''}.`
      case 'not-available':
        return 'You’re on the latest version.'
      case 'error':
        return `Update check failed: ${status.error ?? 'unknown error'}`
      case 'disabled':
        return 'Updates are only available in the installed app.'
      default:
        return 'Check for an update whenever you like.'
    }
  })()

  return (
    <div className="max-w-lg">
      <h2 className="font-serif text-2xl font-medium text-stone-800">Updates</h2>
      <SectionTitle>Automatic updates</SectionTitle>
      <Row
        title="Check for updates on launch"
        desc="Download new versions in the background and install them when you next quit — Renegade never updates while you're using it."
      >
        <Toggle on={autoUpdate} onChange={setAutoUpdate} />
      </Row>
      <SectionTitle>Status</SectionTitle>
      <div className="flex items-center justify-between gap-4 py-3">
        <span
          className={cn('text-sm', status?.state === 'error' ? 'text-rose-600' : 'text-stone-600')}
        >
          {label}
        </span>
        {status?.state === 'downloaded' ? (
          <button
            type="button"
            onClick={() => void window.renegade.installUpdate()}
            className="shrink-0 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-emerald-700"
          >
            Restart &amp; install
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void window.renegade.checkForUpdates()}
            disabled={busy}
            className="shrink-0 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium text-stone-700 transition hover:bg-stone-100 disabled:opacity-50"
          >
            {status?.state === 'checking' ? 'Checking…' : 'Check now'}
          </button>
        )}
      </div>
    </div>
  )
}

function AboutTab() {
  const baseURL = useAppStore((s) => s.baseURL)
  const [version, setVersion] = useState('')
  useEffect(() => {
    if (!baseURL) return
    void fetch(`${baseURL}/health`)
      .then((r) => r.json())
      .then((d: { version?: string }) => setVersion(d?.version ?? ''))
      .catch(() => undefined)
  }, [baseURL])
  return (
    <div className="max-w-lg">
      <h2 className="font-serif text-2xl font-medium text-stone-800">About</h2>
      <p className="mt-5 font-serif text-3xl font-medium tracking-tight text-stone-800">Renegade</p>
      <p className="mt-0.5 text-sm text-stone-500">
        by{' '}
        <a
          href="https://sigmoidal.io"
          target="_blank"
          rel="noreferrer"
          className="font-medium text-stone-600 underline-offset-2 transition hover:text-stone-900 hover:underline"
        >
          Sigmoidal
        </a>
      </p>
      {version && <p className="mt-2 text-sm text-stone-500">Version {version}</p>}
      <p className="mt-4 max-w-md text-sm leading-relaxed text-stone-600">
        Powerful AI that runs on your own machine — free for everyone, fully private, with no account
        and no kill-switch.
      </p>
      <a
        href="https://renegadeapp.ai"
        target="_blank"
        rel="noreferrer"
        className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-stone-700 underline-offset-2 transition hover:text-stone-900 hover:underline"
      >
        <Globe className="h-3.5 w-3.5" /> renegadeapp.ai
      </a>
      <p className="mt-4 flex items-center gap-1.5 text-xs text-stone-400">
        <Lock className="h-3.5 w-3.5" /> Your conversations and models never leave your computer.
      </p>
    </div>
  )
}

export function Settings() {
  const open = useAppStore((s) => s.settingsOpen)
  const setOpen = useAppStore((s) => s.setSettingsOpen)
  const setIntegrationsOpen = useAppStore((s) => s.setIntegrationsOpen)
  const [tab, setTab] = useState<Tab>('general')

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-6 backdrop-blur-sm"
      onClick={() => setOpen(false)}
    >
      <div
        className="flex h-[34rem] max-h-[84vh] w-full max-w-3xl overflow-hidden rounded-2xl bg-stone-50 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Left pane — tabs */}
        <nav className="flex w-48 shrink-0 flex-col gap-0.5 border-r border-stone-200 bg-stone-100/50 p-2">
          <div className="px-2 py-2 font-serif text-lg font-medium text-stone-800">Settings</div>
          {TABS.map(({ key, label, Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={cn(
                'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition',
                tab === key ? 'bg-stone-200/80 text-stone-800' : 'text-stone-500 hover:bg-stone-200/50',
              )}
            >
              <Icon className="h-4 w-4 shrink-0" /> {label}
            </button>
          ))}

          {/* Integrations keeps its own roomy panel — this just launches it (the
              arrow signals it opens a separate window, not a tab here). */}
          <button
            type="button"
            onClick={() => {
              setOpen(false)
              setIntegrationsOpen(true)
            }}
            className="mt-auto flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-stone-500 transition hover:bg-stone-200/50"
          >
            <Plug className="h-4 w-4 shrink-0" /> Integrations
            <ArrowUpRight className="ml-auto h-3.5 w-3.5 text-stone-400" />
          </button>
        </nav>

        {/* Right — content for the active tab */}
        <div className="relative flex-1 overflow-y-auto p-6">
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close settings"
            className="absolute right-4 top-4 rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-200/70 hover:text-stone-600"
          >
            <X className="h-5 w-5" />
          </button>
          {tab === 'general' && <GeneralTab />}
          {tab === 'notifications' && <NotificationsTab />}
          {tab === 'updates' && <UpdatesTab />}
          {tab === 'about' && <AboutTab />}
        </div>
      </div>
    </div>
  )
}
