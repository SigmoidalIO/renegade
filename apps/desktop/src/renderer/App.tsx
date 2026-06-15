import { Plug, Settings2 } from 'lucide-react'
import { useBoot, usePreloadSelectedModel } from './lib/hooks.js'
import { useAppStore } from './lib/store.js'
import { Sidebar } from './components/Sidebar.js'
import { ModelPicker } from './components/ModelPicker.js'
import { ChatView } from './components/ChatView.js'
import { Onboarding } from './components/Onboarding.js'
import { ModelStore } from './components/ModelStore.js'
import { Integrations } from './components/Integrations.js'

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
  const onboardingActive = useAppStore((s) => s.onboardingActive)
  const setOnboardingActive = useAppStore((s) => s.setOnboardingActive)

  // Warm the picked local model into memory ahead of the first message.
  usePreloadSelectedModel()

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
                onClick={() => setOnboardingActive(true)}
                title="Run setup again"
                className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-stone-500 transition hover:bg-stone-200/60"
              >
                <Settings2 className="h-4 w-4" />
                <span className="hidden sm:inline">Setup</span>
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
        {onboardingActive ? (
          <Onboarding onDone={() => setOnboardingActive(false)} />
        ) : (
          <ChatView key={conversationId} />
        )}
      </div>
      <ModelStore />
      <Integrations />
    </div>
  )
}
