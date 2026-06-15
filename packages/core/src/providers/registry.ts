import { createOllama } from 'ai-sdk-ollama'
import { extractReasoningMiddleware, wrapLanguageModel, type LanguageModel } from 'ai'
import type { ModelRef, ProviderKind } from '@renegade/types'
import { normalizeKeepAlive } from '../ollama/client.js'

// Many open models (qwen3, deepseek-r1, …) emit chain-of-thought inside
// <think>…</think> tags in the normal text stream. This middleware pulls that
// into separate `reasoning` parts so the UI can show it collapsed instead of
// dumping it into the answer. Harmless for models that don't use the tag.
const reasoningMiddleware = extractReasoningMiddleware({ tagName: 'think' })

/** Credentials/connection for cloud providers (filled in M2). */
export interface ProviderCredentials {
  apiKey?: string
  baseURL?: string
}

export interface ResolveOptions {
  /** Base URL of the running Ollama server (from the supervisor). */
  ollamaBaseURL: string
  /** Per-provider credentials, keyed by provider kind (cloud). */
  credentials?: Partial<Record<ProviderKind, ProviderCredentials>>
  /** Force the model's chain-of-thought on/off (Ollama `think`). Leave undefined
   *  for the model's default. Set false for quick utility calls (e.g. title
   *  generation) where a `<think>` block would burn the output-token budget
   *  before the actual answer is emitted. */
  think?: boolean
  /** Ollama keep_alive: how long to keep the model resident after the request
   *  (duration string like '5m'/'1h', or -1 for "until evicted"). Undefined uses
   *  the default. */
  keepAlive?: string | number
}

/**
 * Resolve a ModelRef to a Vercel AI SDK LanguageModel. M1 wires Ollama; the
 * cloud branches land in M2 (the shape is here so the daemon route is final).
 */
export function resolveModel(ref: ModelRef, opts: ResolveOptions): LanguageModel {
  return wrapLanguageModel({ model: buildBaseModel(ref, opts), middleware: reasoningMiddleware })
}

function buildBaseModel(ref: ModelRef, opts: ResolveOptions) {
  switch (ref.provider) {
    case 'ollama': {
      const provider = createOllama({ baseURL: opts.ollamaBaseURL })
      // keep_alive keeps the model warm between messages; `think` only when
      // explicitly forced (undefined = the model's own default, which avoids
      // erroring on non-thinking models).
      const settings: { keep_alive: string | number; think?: boolean } = {
        keep_alive: normalizeKeepAlive(opts.keepAlive),
      }
      if (opts.think !== undefined) settings.think = opts.think
      return provider.chat(ref.model, settings)
    }
    case 'openai':
    case 'anthropic':
    case 'groq':
    case 'openai-compatible':
      throw new Error(`Provider "${ref.provider}" is not wired yet (arrives in M2).`)
    default: {
      const exhaustive: never = ref.provider
      throw new Error(`Unknown provider: ${String(exhaustive)}`)
    }
  }
}
