import { Ollama } from 'ollama'
import type { LocalModel, LoadedModel, PullProgress } from '@renegade/types'

/**
 * Default keep-alive: how long Ollama keeps a model resident after a request.
 * Matches Ollama's own 5-minute default — good usability/memory balance, and
 * the user can override it in the UI (passed per-request). Used as the fallback
 * on chat requests (see providers/registry) and explicit preloads.
 */
export const OLLAMA_KEEP_ALIVE = '5m'

/**
 * Normalize a keep-alive value for Ollama. A duration string ('5m','1h') passes
 * through; the special "forever" sentinel must be the NUMBER -1 (the string
 * "-1" fails Ollama's Go duration parse). Undefined falls back to the default.
 */
export function normalizeKeepAlive(value: string | number | undefined): string | number {
  if (value === undefined || value === '') return OLLAMA_KEEP_ALIVE
  if (value === -1 || value === '-1') return -1
  return value
}

/** Ollama `details.family` values whose architecture supports tool-calling even
 *  if a custom model's template doesn't advertise it. */
const TOOL_CAPABLE_FAMILIES = new Set([
  'qwen3',
  'qwen2',
  'qwen',
  'llama',
  'mistral',
  'mixtral',
  'granite',
  'gptoss',
  'gpt-oss',
  'command-r',
  'deepseek2',
])

/** Thin wrapper over the official `ollama` client, normalized to Renegade types. */
export class OllamaClient {
  private client: Ollama

  constructor(baseURL: string) {
    this.client = new Ollama({ host: baseURL })
  }

  setBaseURL(baseURL: string): void {
    this.client = new Ollama({ host: baseURL })
  }

  async listLocal(): Promise<LocalModel[]> {
    const res = await this.client.list()
    return res.models.map((m) => ({
      name: m.name,
      size: m.size,
      digest: m.digest,
      parameterSize: m.details?.parameter_size,
      quantization: m.details?.quantization_level,
      family: m.details?.family,
      modifiedAt: m.modified_at ? new Date(m.modified_at).toISOString() : undefined,
    }))
  }

  async listLoaded(): Promise<LoadedModel[]> {
    const res = await this.client.ps()
    return res.models.map((m) => ({
      name: m.name,
      sizeVram: m.size_vram,
      expiresAt: m.expires_at ? new Date(m.expires_at).toISOString() : undefined,
    }))
  }

  /**
   * Stream pull progress. `model` may be a library name or `hf.co/{user}/{repo}:{quant}`.
   * Pass an AbortSignal to cancel — this aborts the underlying request so the
   * Ollama server stops downloading, not just the stream consumer.
   */
  async *pull(model: string, signal?: AbortSignal): AsyncGenerator<PullProgress> {
    const iterator = await this.client.pull({ model, stream: true })
    const onAbort = () => iterator.abort()
    if (signal) {
      if (signal.aborted) iterator.abort()
      else signal.addEventListener('abort', onAbort, { once: true })
    }
    try {
      for await (const part of iterator) {
        const total = part.total
        const completed = part.completed
        const percent =
          total && completed ? Math.min(100, Math.round((completed / total) * 100)) : undefined
        yield {
          status: part.status,
          digest: part.digest,
          total,
          completed,
          percent,
          done: part.status === 'success',
        }
      }
    } catch (err) {
      if (signal?.aborted) return // clean cancellation
      throw err
    } finally {
      signal?.removeEventListener('abort', onAbort)
    }
  }

  async delete(model: string): Promise<void> {
    await this.client.delete({ model })
  }

  /**
   * Load a model into memory without generating anything. Ollama treats a
   * `generate` with an empty prompt as a pure "load" (returns once the weights
   * are resident), so calling this when the user picks a model hides the
   * cold-load latency before their first message. Sets keep_alive so it stays
   * warm. Best-effort: callers should ignore failures (model may not be pulled).
   */
  async load(model: string, keepAlive?: string | number): Promise<void> {
    await this.client.generate({ model, prompt: '', keep_alive: normalizeKeepAlive(keepAlive) })
  }

  async show(model: string): Promise<unknown> {
    return this.client.show({ model })
  }

  private capsCache = new Map<string, string[]>()

  /**
   * Drop cached capabilities so the next query re-reads /api/show. Call after a
   * model is (re)pulled or deleted: a model's capabilities (e.g. `thinking`) are
   * only reliably reported once its template is fully present, so a reading taken
   * mid-download must not stick — otherwise thinking stays disabled and the
   * model's chain-of-thought leaks into the answer text.
   */
  invalidateCapabilities(model?: string): void {
    if (model) this.capsCache.delete(model)
    else this.capsCache.clear()
  }

  /**
   * Model capabilities (e.g. ['completion','vision','tools','thinking']) via /api/show.
   * Ollama derives 'tools' from the chat TEMPLATE (it must contain a `.Tools`
   * block), so a custom model on a tool-capable architecture — e.g. a qwen3-based
   * model with a thinking-only template — gets wrongly flagged no-tools. We
   * supplement the flag with an architecture-family allowlist so those models
   * aren't blocked. (Truly tool-less families like gemma3 stay gated.)
   */
  async capabilities(model: string): Promise<string[]> {
    const cached = this.capsCache.get(model)
    if (cached) return cached
    try {
      const info = (await this.client.show({ model })) as unknown as {
        capabilities?: string[]
        details?: { family?: string }
      }
      const caps = Array.isArray(info.capabilities) ? [...info.capabilities] : []
      const family = info.details?.family?.toLowerCase() ?? ''
      if (!caps.includes('tools') && TOOL_CAPABLE_FAMILIES.has(family)) caps.push('tools')
      this.capsCache.set(model, caps)
      return caps
    } catch {
      return []
    }
  }
}
