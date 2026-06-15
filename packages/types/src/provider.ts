import { z } from 'zod'

/**
 * The set of provider "kinds" Renegade can route a chat to.
 * `ollama` is local; the rest are cloud (reached via the Vercel AI SDK).
 * `openai-compatible` is the generic adapter (OpenRouter / Together / Mistral /
 * LM Studio / vLLM / custom) configured with a base URL + key.
 */
export const ProviderKind = z.enum([
  'ollama',
  'openai',
  'anthropic',
  'groq',
  'openai-compatible',
])
export type ProviderKind = z.infer<typeof ProviderKind>

export const CLOUD_PROVIDERS: ProviderKind[] = [
  'openai',
  'anthropic',
  'groq',
  'openai-compatible',
]

/** A fully-qualified reference to a model on a specific provider. */
export const ModelRef = z.object({
  provider: ProviderKind,
  /** Provider-native model id, e.g. `llama3.1:8b`, `gpt-4o`, `claude-3-7-sonnet`. */
  model: z.string().min(1),
})
export type ModelRef = z.infer<typeof ModelRef>

/**
 * Canonical string form `"<provider>:<model>"`. Because Ollama model ids
 * themselves contain colons (`llama3.1:8b`), only the FIRST colon is the
 * provider separator.
 */
export function formatModelId(ref: ModelRef): string {
  return `${ref.provider}:${ref.model}`
}

export function parseModelId(id: string): ModelRef {
  const idx = id.indexOf(':')
  if (idx === -1) {
    throw new Error(`Invalid model id (expected "provider:model"): ${id}`)
  }
  const provider = ProviderKind.parse(id.slice(0, idx))
  const model = id.slice(idx + 1)
  return { provider, model }
}

/** Per-provider connection/credential config (cloud only; ollama needs none). */
export const ProviderConfig = z.object({
  kind: ProviderKind,
  /** Whether a usable credential is present (the key value never leaves main/daemon). */
  hasKey: z.boolean().default(false),
  /** Base URL override — required for `openai-compatible`, optional elsewhere. */
  baseURL: z.string().url().optional(),
  /** Human label for the generic adapter, e.g. "OpenRouter". */
  label: z.string().optional(),
})
export type ProviderConfig = z.infer<typeof ProviderConfig>
