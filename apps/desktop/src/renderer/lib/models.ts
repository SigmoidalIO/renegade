import type { LocalModel, ModelRef } from '@renegade/types'

// Families that aren't instruction/chat models — skip them when auto-selecting
// a default so a fresh user doesn't land on a base model that emits gibberish.
const NON_CHAT_FAMILIES = new Set(['gpt2', 'bert', 'nomic-bert', 'mxbai'])

/** Choose a sensible default chat model from the installed list. */
export function pickDefaultModel(models: LocalModel[]): ModelRef | null {
  if (models.length === 0) return null
  const chatty = models.find((m) => !NON_CHAT_FAMILIES.has((m.family ?? '').toLowerCase()))
  return { provider: 'ollama', model: (chatty ?? models[0]!).name }
}
