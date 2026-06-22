import { create } from 'zustand'
import type { UIMessage } from 'ai'
import type {
  ConversationSummary,
  LocalModel,
  ModelRef,
  OllamaStatus,
  UpdateStatus,
} from '@renegade/types'
import { uuid } from './util.js'

const KEEP_ALIVE_KEY = 'renegade.keepAlive'
const DEFAULT_KEEP_ALIVE = '5m'

function loadKeepAlive(): string {
  try {
    return localStorage.getItem(KEEP_ALIVE_KEY) || DEFAULT_KEEP_ALIVE
  } catch {
    return DEFAULT_KEEP_ALIVE
  }
}

const NOTIFY_KEY = 'renegade.notifyOnDownload'
const NOTIFY_GEN_KEY = 'renegade.notifyOnGenerationComplete'
const NOTIFY_INPUT_KEY = 'renegade.notifyOnInputRequest'
/** All notification prefs default OFF (opt-in). */
function loadFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}
function saveFlag(key: string, v: boolean): void {
  try {
    localStorage.setItem(key, v ? '1' : '0')
  } catch {
    /* storage unavailable — keep in-memory only */
  }
}

const AUTO_UPDATE_KEY = 'renegade.autoUpdate'
function loadAutoUpdate(): boolean {
  try {
    return localStorage.getItem(AUTO_UPDATE_KEY) !== '0' // default ON
  } catch {
    return true
  }
}

export interface PullState {
  percent: number
  status: string
  done: boolean
  error?: string
  /** Download speed in bytes/sec (smoothed), when available. */
  speed?: number
}

interface AppState {
  /** Base URL of the local daemon, e.g. http://127.0.0.1:54321. */
  baseURL: string | null
  setBaseURL: (b: string) => void

  ollama: OllamaStatus
  setOllama: (s: OllamaStatus) => void

  localModels: LocalModel[]
  setLocalModels: (m: LocalModel[]) => void

  selectedModel: ModelRef | null
  setSelectedModel: (m: ModelRef | null) => void

  /** Name of the local model currently being warmed into memory (preload in
   *  flight), or null. Drives the "loading…" hint next to the model picker. */
  loadingModel: string | null
  setLoadingModel: (name: string | null) => void

  /** Ollama keep_alive setting: how long a model stays resident after use.
   *  Duration string ('5m','30m','1h') or '-1' for "until I switch or quit".
   *  Persisted to localStorage so it survives restarts. */
  keepAlive: string
  setKeepAlive: (value: string) => void

  /** Model capabilities (e.g. ['vision','tools']) keyed by raw model name. */
  capsByModel: Record<string, string[]>
  setCaps: (name: string, caps: string[]) => void

  /** History sidebar list. */
  conversations: ConversationSummary[]
  setConversations: (c: ConversationSummary[]) => void

  /** Model store modal visibility. */
  storeOpen: boolean
  setStoreOpen: (open: boolean) => void

  /** Integrations store modal visibility. */
  integrationsOpen: boolean
  setIntegrationsOpen: (open: boolean) => void

  /** Settings modal visibility. */
  settingsOpen: boolean
  setSettingsOpen: (open: boolean) => void

  /** Fire an OS notification when a model finishes downloading. Persisted. */
  notifyOnDownload: boolean
  setNotifyOnDownload: (v: boolean) => void

  /** Notify when a chat response finishes (poll a long generation). Persisted. */
  notifyOnGenerationComplete: boolean
  setNotifyOnGenerationComplete: (v: boolean) => void

  /** Notify when Renegade needs input — e.g. a tool-call approval. Persisted. */
  notifyOnInputRequest: boolean
  setNotifyOnInputRequest: (v: boolean) => void

  /** Check for / download app updates automatically on launch. Persisted. */
  autoUpdate: boolean
  setAutoUpdate: (v: boolean) => void

  /** Latest app-update status pushed from the main process (or null). */
  updateStatus: UpdateStatus | null
  setUpdateStatus: (s: UpdateStatus) => void

  /** Whether the onboarding flow is showing (set at boot if not set up, or
   *  manually via "Run setup again"). Latched until the user finishes it. */
  onboardingActive: boolean
  setOnboardingActive: (active: boolean) => void

  /** In-flight model pulls, keyed by model name. Survives the modal closing. */
  pulls: Record<string, PullState>
  setPull: (name: string, state: PullState) => void
  clearPull: (name: string) => void

  /** Current conversation id (owned by the renderer, sent to the daemon). */
  conversationId: string
  /** Messages to seed the chat with when opening a saved conversation. */
  pendingMessages: UIMessage[] | null

  startNewConversation: () => void
  openConversation: (id: string, messages: UIMessage[]) => void
}

export const useAppStore = create<AppState>((set) => ({
  baseURL: null,
  setBaseURL: (baseURL) => set({ baseURL }),
  ollama: { state: 'unknown' },
  setOllama: (ollama) => set({ ollama }),
  localModels: [],
  setLocalModels: (localModels) => set({ localModels }),
  selectedModel: null,
  setSelectedModel: (selectedModel) => set({ selectedModel }),
  loadingModel: null,
  setLoadingModel: (loadingModel) => set({ loadingModel }),
  keepAlive: loadKeepAlive(),
  setKeepAlive: (keepAlive) =>
    set(() => {
      try {
        localStorage.setItem(KEEP_ALIVE_KEY, keepAlive)
      } catch {
        /* private mode / storage unavailable — keep in-memory only */
      }
      return { keepAlive }
    }),
  capsByModel: {},
  setCaps: (name, caps) => set((s) => ({ capsByModel: { ...s.capsByModel, [name]: caps } })),
  conversations: [],
  setConversations: (conversations) => set({ conversations }),
  storeOpen: false,
  setStoreOpen: (storeOpen) => set({ storeOpen }),
  integrationsOpen: false,
  setIntegrationsOpen: (integrationsOpen) => set({ integrationsOpen }),
  settingsOpen: false,
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  notifyOnDownload: loadFlag(NOTIFY_KEY),
  setNotifyOnDownload: (notifyOnDownload) =>
    set(() => {
      saveFlag(NOTIFY_KEY, notifyOnDownload)
      return { notifyOnDownload }
    }),
  notifyOnGenerationComplete: loadFlag(NOTIFY_GEN_KEY),
  setNotifyOnGenerationComplete: (notifyOnGenerationComplete) =>
    set(() => {
      saveFlag(NOTIFY_GEN_KEY, notifyOnGenerationComplete)
      return { notifyOnGenerationComplete }
    }),
  notifyOnInputRequest: loadFlag(NOTIFY_INPUT_KEY),
  setNotifyOnInputRequest: (notifyOnInputRequest) =>
    set(() => {
      saveFlag(NOTIFY_INPUT_KEY, notifyOnInputRequest)
      return { notifyOnInputRequest }
    }),
  autoUpdate: loadAutoUpdate(),
  setAutoUpdate: (autoUpdate) =>
    set(() => {
      try {
        localStorage.setItem(AUTO_UPDATE_KEY, autoUpdate ? '1' : '0')
      } catch {
        /* storage unavailable — keep in-memory only */
      }
      return { autoUpdate }
    }),
  updateStatus: null,
  setUpdateStatus: (updateStatus) => set({ updateStatus }),
  onboardingActive: false,
  setOnboardingActive: (onboardingActive) => set({ onboardingActive }),
  pulls: {},
  setPull: (name, state) => set((s) => ({ pulls: { ...s.pulls, [name]: state } })),
  clearPull: (name) =>
    set((s) => {
      const next = { ...s.pulls }
      delete next[name]
      return { pulls: next }
    }),
  conversationId: uuid(),
  pendingMessages: null,
  startNewConversation: () => set({ conversationId: uuid(), pendingMessages: null }),
  openConversation: (id, messages) => set({ conversationId: id, pendingMessages: messages }),
}))
