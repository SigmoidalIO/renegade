export interface ParsedModelInput {
  valid: boolean
  /** Normalized name to send to /api/pull. */
  name: string
  kind: 'library' | 'huggingface' | 'registry' | 'invalid'
  hint?: string
}

/**
 * Validate/normalize a free-text model name for /api/pull. Distinguishes an
 * Ollama library name ("llama3.2:3b") from a HuggingFace GGUF ("hf.co/user/repo")
 * from a namespaced registry name. Rules verified against Ollama + HF (2026-06).
 */
export function parseModelInput(raw: string): ParsedModelInput {
  let s = raw.trim()
  if (!s) return { valid: false, name: '', kind: 'invalid' }

  // Strip scheme + trailing slash (users paste browser URLs).
  s = s.replace(/^https?:\/\//i, '').replace(/\/+$/, '')

  const lower = s.toLowerCase()
  if (lower.startsWith('hf.co/') || lower.startsWith('huggingface.co/')) {
    // Strip HF file-browser paths (/tree/main, /blob/…, /resolve/…) down to user/repo[:tag].
    const m = s.match(/^(hf\.co|huggingface\.co)\/([^/\s]+)\/([^/\s:]+)(:[^/\s]+)?/i)
    if (m) s = `${m[1]}/${m[2]}/${m[3]}${m[4] ?? ''}`
    if (/^(hf\.co|huggingface\.co)\/[^/\s]+\/[^/\s:]+(?::[^/\s]+)?$/i.test(s)) {
      return { valid: true, name: s, kind: 'huggingface' }
    }
    return { valid: false, name: s, kind: 'invalid', hint: 'Use hf.co/{user}/{repo}:{quant}' }
  }

  // Ollama library name: "llama3.2:3b", "mistral", "qwen2.5-coder:7b".
  if (/^[a-z0-9._-]+(?::[a-z0-9._-]+)?$/i.test(s)) {
    return { valid: true, name: s, kind: 'library' }
  }

  // One slash, no domain → an Ollama-registry namespaced name (NOT HuggingFace).
  if (/^[^/\s]+\/[^/\s]+(?::[^/\s]+)?$/.test(s)) {
    return {
      valid: true,
      name: s,
      kind: 'registry',
      hint: 'Treated as an Ollama-registry name. For a HuggingFace model, prefix with hf.co/',
    }
  }

  return { valid: false, name: s, kind: 'invalid', hint: 'Not a valid model name or hf.co URL.' }
}
