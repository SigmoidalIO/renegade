import { useEffect } from 'react'
import { Plug, Settings2 } from 'lucide-react'
import { useBoot, usePreloadSelectedModel, useUpdates } from './lib/hooks.js'
import { useAppStore } from './lib/store.js'
import { Sidebar } from './components/Sidebar.js'
import { ModelPicker } from './components/ModelPicker.js'
import { ChatView } from './components/ChatView.js'
import { Onboarding } from './components/Onboarding.js'
import { ModelStore } from './components/ModelStore.js'
import { Integrations } from './components/Integrations.js'
import { Settings } from './components/Settings.js'

function Splash({ label }: { label: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center">
      <h1 className="font-serif text-5xl font-medium tracking-tight text-stone-700">Renegade</h1>
      <p className="mt-3 text-sm text-stone-400">{label}</p>
    </div>
  )
}

export function App() {
  const { error, booted } = useBoot()
  const baseURL = useAppStore((s) => s.baseURL)
  const conversationId = useAppStore((s) => s.conversationId)
  const setIntegrationsOpen = useAppStore((s) => s.setIntegrationsOpen)
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen)
  const onboardingActive = useAppStore((s) => s.onboardingActive)
  const setOnboardingActive = useAppStore((s) => s.setOnboardingActive)
  const updateStatus = useAppStore((s) => s.updateStatus)

  // Warm the picked local model into memory ahead of the first message.
  usePreloadSelectedModel()
  // Watch for app updates (checks on launch if the user opted in).
  useUpdates()

  // ⌘, (the macOS Settings shortcut) opens Settings, like a native app.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === ',') {
        e.preventDefault()
        useAppStore.getState().setSettingsOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (error) return <Splash label={error} />
  if (!baseURL || !booted) return <Splash label="starting the engine…" />

  return (
    <div className="flex h-full">
      {/* Hide chat history during onboarding for a clean, focused flow. */}
      {!onboardingActive && <Sidebar />}
      <div className="flex flex-1 flex-col overflow-hidden">
        <header className="app-drag flex h-11 shrink-0 items-center justify-between border-b border-stone-200/70 px-3">
          <div>{!onboardingActive && <ModelPicker />}</div>
          {!onboardingActive && (
            <div className="app-no-drag flex items-center gap-1">
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                title="Settings (⌘,)"
                className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-stone-500 transition hover:bg-stone-200/60"
              >
                <Settings2 className="h-4 w-4" />
                <span className="hidden sm:inline">Settings</span>
              </button>
              <button
                type="button"
                onClick={() => setIntegrationsOpen(true)}
                title="Integrations"
                className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-stone-500 transition hover:bg-stone-200/60"
              >
                <Plug className="h-4 w-4" />
                <span className="hidden sm:inline">Integrations</span>
              </button>
            </div>
          )}
        </header>
        {!onboardingActive && updateStatus?.state === 'downloaded' && (
          <div className="flex items-center justify-between gap-3 border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">
            <span>
              A new version of Renegade is ready
              {updateStatus.version ? ` (${updateStatus.version})` : ''}.
            </span>
            <button
              type="button"
              onClick={() => void window.renegade.installUpdate()}
              className="shrink-0 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-emerald-700"
            >
              Restart &amp; install
            </button>
          </div>
        )}
        {onboardingActive ? (
          <Onboarding onDone={() => setOnboardingActive(false)} />
        ) : (
          <ChatView key={conversationId} />
        )}
      </div>
      <ModelStore />
      <Integrations />
      <Settings />
    </div>
  )
}
