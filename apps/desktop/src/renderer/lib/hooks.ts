import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { parseModelId, type DaemonEvent } from '@renegade/types'
import { pickDefaultModel } from './models.js'
import { friendlyModel } from './modelName.js'
import { DaemonApi } from './api.js'
import { useAppStore } from './store.js'
import { toUIMessages } from './convert.js'

/** Refresh the history list, open a conversation, or delete one. */
export function useConversationActions() {
  const api = useApi()

  const refresh = useCallback(async () => {
    if (!api) return
    try {
      useAppStore.getState().setConversations(await api.conversations())
    } catch {
      /* daemon not ready */
    }
  }, [api])

  const open = useCallback(
    async (id: string) => {
      if (!api) return
      const conv = await api.conversation(id)
      const store = useAppStore.getState()
      store.openConversation(id, toUIMessages(conv))
      // Restore the model this conversation was last using.
      if (conv.model) {
        try {
          store.setSelectedModel(parseModelId(conv.model))
        } catch {
          /* unparseable / legacy model id — keep current selection */
        }
      }
    },
    [api],
  )

  const remove = useCallback(
    async (id: string) => {
      if (!api) return
      await api.deleteConversation(id)
      const store = useAppStore.getState()
      if (store.conversationId === id) store.startNewConversation()
      await refresh()
    },
    [api, refresh],
  )

  return { refresh, open, remove }
}

/** Memoized daemon API client bound to the current base URL. */
export function useApi(): DaemonApi | null {
  const baseURL = useAppStore((s) => s.baseURL)
  return useMemo(() => (baseURL ? new DaemonApi(baseURL) : null), [baseURL])
}

// In-flight pulls, module-level so Cancel works from any component instance.
const pullControllers = new Map<string, AbortController>()

/** Pull/cancel/delete models, tracking progress + download speed in the store. */
export function useModelActions() {
  const api = useApi()
  const refresh = useRefreshLocalModels()

  const pull = useCallback(
    async (name: string) => {
      if (!api || pullControllers.has(name)) return
      const { setPull, clearPull } = useAppStore.getState()
      const controller = new AbortController()
      pullControllers.set(name, controller)
      setPull(name, { percent: 0, status: 'starting…', done: false })

      // Speed estimate from per-layer `completed` deltas (EMA-smoothed, reset per digest).
      let lastDigest: string | undefined
      let lastCompleted = 0
      let lastTime = performance.now()
      let speed = 0
      let errored = false

      try {
        await api.pullModel(
          name,
          (p) => {
            const now = performance.now()
            if (p.digest !== lastDigest) {
              lastDigest = p.digest
              lastCompleted = p.completed ?? 0
              lastTime = now
            } else if (p.completed != null && p.completed >= lastCompleted) {
              const dt = (now - lastTime) / 1000
              if (dt >= 0.3) {
                const inst = (p.completed - lastCompleted) / dt
                speed = speed ? speed * 0.6 + inst * 0.4 : inst
                lastCompleted = p.completed
                lastTime = now
              }
            }
            if (p.error || p.status === 'error') errored = true
            setPull(name, {
              percent: p.percent ?? 0,
              status: p.status,
              done: !!p.done,
              error: p.error,
              speed: speed > 0 && !p.done ? speed : undefined,
            })
          },
          controller.signal,
        )
      } catch (err) {
        pullControllers.delete(name)
        if (controller.signal.aborted) {
          clearPull(name)
          return
        }
        setPull(name, { percent: 0, status: 'error', done: true, error: String(err) })
        return
      }

      pullControllers.delete(name)
      if (!errored) {
        await refresh()
        setPull(name, { percent: 100, status: 'installed', done: true })
        // Desktop notification on completion, if enabled (Settings → Notifications).
        if (
          useAppStore.getState().notifyOnDownload &&
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted'
        ) {
          try {
            new Notification('Renegade', { body: `${friendlyModel(name).name} finished downloading` })
          } catch {
            /* notifications unavailable — ignore */
          }
        }
        setTimeout(() => clearPull(name), 1500)
      }
    },
    [api, refresh],
  )

  const cancel = useCallback((name: string) => {
    pullControllers.get(name)?.abort()
    pullControllers.delete(name)
    useAppStore.getState().clearPull(name)
  }, [])

  const remove = useCallback(
    async (name: string) => {
      if (!api) return
      await api.deleteModel(name)
      await refresh()
    },
    [api, refresh],
  )

  return { pull, cancel, remove, refresh }
}

/** Capabilities (vision/tools/…) of the currently selected model, fetched + cached. */
export function useSelectedCapabilities(): string[] {
  const api = useApi()
  const selected = useAppStore((s) => s.selectedModel)
  const caps = useAppStore((s) => (selected ? s.capsByModel[selected.model] : undefined))

  useEffect(() => {
    if (!api || !selected) return
    if (useAppStore.getState().capsByModel[selected.model]) return
    void api
      .modelCapabilities(selected.model)
      .then((r) => useAppStore.getState().setCaps(selected.model, r.capabilities))
      .catch(() => undefined)
  }, [api, selected])

  return caps ?? []
}

/**
 * Warm the selected local model into memory as soon as it's picked, so the
 * first message doesn't pay the cold-load latency (a 14B is ~9 GB to load).
 * Debounced so flicking through the picker only preloads the settled choice;
 * cloud models are skipped. Best-effort — failures are silently ignored.
 */
export function usePreloadSelectedModel(): void {
  const api = useApi()
  const selected = useAppStore((s) => s.selectedModel)
  // Monotonic token per fired preload. Comparing by model NAME alone can't tell
  // two preloads of the SAME model apart (A→B→A), so a stale first preload could
  // clear the spinner while the current one is still loading. The token fixes that.
  const seq = useRef(0)
  useEffect(() => {
    if (!api || !selected || selected.provider !== 'ollama') return
    const model = selected.model
    const t = setTimeout(() => {
      const token = ++seq.current
      const { setLoadingModel, keepAlive } = useAppStore.getState()
      setLoadingModel(model)
      void api
        .preloadModel(model, keepAlive)
        .catch(() => undefined)
        .finally(() => {
          // Only the most-recently-fired preload may clear the flag.
          if (seq.current === token) useAppStore.getState().setLoadingModel(null)
        })
    }, 400)
    return () => clearTimeout(t)
  }, [api, selected])
}

/**
 * Whole-number seconds since `active` last became true (0 while inactive). One
 * continuous counter for the generation, so the elapsed time shown by the
 * post-send dots carries straight into the live "Thinking" reasoning header
 * instead of resetting when one hands off to the other.
 */
export function useElapsedSeconds(active: boolean): number {
  const [secs, setSecs] = useState(0)
  useEffect(() => {
    setSecs(0)
    if (!active) return
    const id = setInterval(() => setSecs((s) => s + 1), 1000)
    return () => clearInterval(id)
  }, [active])
  return secs
}

/**
 * Subscribe to app-update status and, if the user has auto-update enabled, kick
 * off a check on launch. The renderer decides WHEN to check (opt-in); the main
 * process handles the actual download + install-on-quit.
 */
export function useUpdates(): void {
  useEffect(() => {
    const bridge = window.renegade
    if (!bridge?.onUpdateStatus) return
    const off = bridge.onUpdateStatus((s) => useAppStore.getState().setUpdateStatus(s))
    if (useAppStore.getState().autoUpdate) {
      void bridge.checkForUpdates().catch(() => undefined)
    }
    return off
  }, [])
}

/** Refresh the local-model list, auto-selecting the first if none chosen. */
export function useRefreshLocalModels(): () => Promise<void> {
  const api = useApi()
  return useMemo(
    () => async () => {
      if (!api) return
      try {
        const models = await api.localModels()
        const { setLocalModels, selectedModel, setSelectedModel } = useAppStore.getState()
        setLocalModels(models)
        if (!selectedModel) {
          const def = pickDefaultModel(models)
          if (def) setSelectedModel(def)
        }
      } catch {
        /* daemon not ready */
      }
    },
    [api],
  )
}

/**
 * One-time boot: learn the daemon port over IPC, load initial Ollama + model
 * state, and subscribe to the daemon's SSE event stream.
 */
export function useBoot(): { booted: boolean; error?: string } {
  const setBaseURL = useAppStore((s) => s.setBaseURL)
  const setOllama = useAppStore((s) => s.setOllama)
  const [booted, setBooted] = useState(false)
  const [error, setError] = useState<string>()
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true
    let es: EventSource | undefined
    let settleTimer: ReturnType<typeof setTimeout> | undefined

    async function boot() {
      if (!window.renegade) {
        setError('Desktop shell not detected (preload missing).')
        return
      }
      try {
        const info = await window.renegade.getBootInfo()
        const base = `http://127.0.0.1:${info.daemonPort}`
        setBaseURL(base)

        const api = new DaemonApi(base)

        // Defer the onboarding decision until Ollama has SETTLED. At launch it's
        // usually still 'starting' (autoStart spawns it in the background), and
        // deciding then would wrongly flash onboarding / "No model". So we hold
        // the splash until a settled state (running/external/absent/error), then
        // decide ONCE and reveal the app. A timeout backstops a stuck engine.
        let decided = false
        const decide = (state: string | undefined, models: readonly unknown[]) => {
          if (decided) return
          const ready = state === 'running' || state === 'external'
          const settled = ready || state === 'absent' || state === 'error'
          if (!settled) return // transient (unknown/starting) — keep waiting
          decided = true
          if (settleTimer) clearTimeout(settleTimer)
          if (!ready || models.length === 0) useAppStore.getState().setOnboardingActive(true)
          setBooted(true)
        }

        const [status, models, conversations] = await Promise.all([
          api.ollamaStatus().catch(() => undefined),
          api.localModels().catch(() => []),
          api.conversations().catch(() => []),
        ])
        if (status) setOllama(status)
        const store = useAppStore.getState()
        store.setLocalModels(models)
        store.setConversations(conversations)
        if (!store.selectedModel) {
          const def = pickDefaultModel(models)
          if (def) store.setSelectedModel(def)
        }

        es = new EventSource(`${base}/api/events`)
        es.onmessage = (ev) => {
          try {
            const event = JSON.parse(ev.data) as DaemonEvent
            if (event.type === 'ollama-status') {
              setOllama(event.status)
              const state = event.status.state
              const ready = state === 'running' || state === 'external'
              // When Ollama becomes ready, the boot model list (fetched before it
              // was up) may be empty — re-fetch, then decide with fresh data.
              if (ready && useAppStore.getState().localModels.length === 0) {
                void api
                  .localModels()
                  .then((m) => {
                    const s = useAppStore.getState()
                    s.setLocalModels(m)
                    if (!s.selectedModel) {
                      const def = pickDefaultModel(m)
                      if (def) s.setSelectedModel(def)
                    }
                    decide(state, m)
                  })
                  .catch(() => decide(state, useAppStore.getState().localModels))
              } else {
                decide(state, useAppStore.getState().localModels)
              }
            } else if (event.type === 'vault-changed') {
              void api
                .conversations()
                .then((c) => useAppStore.getState().setConversations(c))
                .catch(() => undefined)
            }
          } catch {
            /* keepalive */
          }
        }

        // Decide immediately if Ollama is already settled; else wait for events.
        decide(status?.state, models)
        // Backstop: don't hold the splash forever if the engine never settles —
        // reveal the app, and show onboarding only if no models turned up.
        settleTimer = setTimeout(() => {
          if (decided) return
          decided = true
          if (useAppStore.getState().localModels.length === 0) {
            useAppStore.getState().setOnboardingActive(true)
          }
          setBooted(true)
        }, 12_000)
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
      }
    }

    void boot()
    return () => {
      es?.close()
      if (settleTimer) clearTimeout(settleTimer)
    }
  }, [setBaseURL, setOllama])

  return { booted, error }
}
