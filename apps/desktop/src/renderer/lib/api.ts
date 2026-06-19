import type {
  CatalogModel,
  Conversation,
  ConversationSummary,
  CustomIntegrationInput,
  IntegrationInfo,
  LoadedModel,
  LocalModel,
  OllamaStatus,
  PullProgress,
} from '@renegade/types'

/** Typed client for the local daemon's HTTP API. */
export class DaemonApi {
  constructor(private readonly baseURL: string) {}

  private async json<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${this.baseURL}${path}`, init)
    if (!res.ok) throw new Error(`${path} → HTTP ${res.status}`)
    return (await res.json()) as T
  }

  /** Like `json`, but surfaces the daemon's `{ error }` body in the thrown
   *  message (for forms where the user needs to see why something failed). */
  private async send<T>(path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${this.baseURL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    if (!res.ok) {
      let msg = `HTTP ${res.status}`
      try {
        const b = (await res.json()) as { error?: string }
        if (b?.error) msg = b.error
      } catch {
        /* non-JSON error body */
      }
      throw new Error(msg)
    }
    return (await res.json()) as T
  }

  ollamaStatus(): Promise<OllamaStatus> {
    return this.json('/api/ollama/status')
  }

  catalog(): Promise<CatalogModel[]> {
    return this.json('/api/models/catalog')
  }

  localModels(): Promise<LocalModel[]> {
    return this.json('/api/models/local')
  }

  loadedModels(): Promise<LoadedModel[]> {
    return this.json('/api/models/loaded')
  }

  modelCapabilities(name: string): Promise<{ capabilities: string[] }> {
    return this.json(`/api/models/capabilities?name=${encodeURIComponent(name)}`)
  }

  deleteModel(name: string): Promise<{ ok: boolean }> {
    return this.json(`/api/models/${encodeURIComponent(name)}`, { method: 'DELETE' })
  }

  /** Warm a local model into memory so the first message isn't a cold load.
   *  Fire-and-forget; resolves once Ollama reports the model resident. */
  preloadModel(model: string, keepAlive?: string | number): Promise<{ ok: boolean }> {
    return this.json('/api/models/preload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, keepAlive }),
    })
  }

  /** Subscribe an email to the newsletter (proxied through the daemon, since the
   *  renderer's CSP blocks external hosts). Throws the daemon's message on failure. */
  newsletterSignup(email: string): Promise<{ ok: boolean }> {
    return this.send('/api/newsletter', { email })
  }

  conversations(): Promise<ConversationSummary[]> {
    return this.json('/api/conversations')
  }

  integrations(): Promise<IntegrationInfo[]> {
    return this.json('/api/integrations')
  }

  setIntegration(
    id: string,
    patch: { enabled?: boolean; askFirst?: boolean; allowTool?: string; disallowTool?: string },
  ): Promise<unknown> {
    return this.json(`/api/integrations/${encodeURIComponent(id)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    })
  }

  /** Begin an OAuth flow → returns the consent URL to open (or connected:true). */
  connectIntegration(id: string): Promise<{ authorizationUrl: string | null; connected?: boolean }> {
    return this.json(`/api/integrations/${encodeURIComponent(id)}/connect`, { method: 'POST' })
  }

  disconnectIntegration(id: string): Promise<{ ok: boolean }> {
    return this.json(`/api/integrations/${encodeURIComponent(id)}/disconnect`, { method: 'POST' })
  }

  /** Add a user-defined MCP server. Throws with the daemon's message on bad input. */
  addCustomIntegration(input: CustomIntegrationInput): Promise<{ ok: boolean; id: string }> {
    return this.send('/api/integrations/custom', input)
  }

  removeCustomIntegration(id: string): Promise<{ ok: boolean }> {
    return this.json(`/api/integrations/custom/${encodeURIComponent(id)}`, { method: 'DELETE' })
  }

  /** Connect with current creds + (re)discover the server's tools. Throws the
   *  daemon's message on a bad URL/token/unreachable host. */
  refreshTools(id: string): Promise<{ tools: string[] }> {
    return this.send(`/api/integrations/${encodeURIComponent(id)}/refresh-tools`)
  }

  conversation(id: string): Promise<Conversation> {
    return this.json(`/api/conversations/${encodeURIComponent(id)}`)
  }

  deleteConversation(id: string): Promise<{ ok: boolean }> {
    return this.json(`/api/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' })
  }

  /** Trigger install/start of Ollama, streaming status. */
  installOllama(onStatus: (s: OllamaStatus) => void, signal?: AbortSignal): Promise<void> {
    return streamSSE<OllamaStatus>(`${this.baseURL}/api/ollama/install`, {}, onStatus, signal)
  }

  /** Pull a model (library name or `hf.co/...`), streaming progress. */
  pullModel(
    model: string,
    onProgress: (p: PullProgress) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    return streamSSE<PullProgress>(`${this.baseURL}/api/models/pull`, { model }, onProgress, signal)
  }
}

/** POST + consume a `data: {json}\n\n` SSE stream until the server closes it. */
async function streamSSE<T>(
  url: string,
  body: unknown,
  onEvent: (event: T) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  if (!res.ok || !res.body) throw new Error(`${url} → HTTP ${res.status}`)
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let idx: number
    while ((idx = buffer.indexOf('\n\n')) !== -1) {
      const frame = buffer.slice(0, idx)
      buffer = buffer.slice(idx + 2)
      for (const line of frame.split('\n')) {
        if (line.startsWith('data:')) {
          const payload = line.slice(5).trim()
          if (payload) {
            try {
              onEvent(JSON.parse(payload) as T)
            } catch {
              /* ignore malformed frame */
            }
          }
        }
      }
    }
  }
}
