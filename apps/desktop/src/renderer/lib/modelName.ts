// Map raw Ollama model ids → human-friendly names. The raw id is always kept
// as subtext so power users still see exactly what's loaded.
const FAMILY: [RegExp, string][] = [
  [/^qwen2\.5-coder/, 'Qwen2.5 Coder'],
  [/^qwen2\.5vl/, 'Qwen2.5-VL'],
  [/^qwen2\.5/, 'Qwen2.5'],
  [/^qwen3/, 'Qwen3'],
  [/^qwen2/, 'Qwen2'],
  [/^qwen/, 'Qwen'],
  [/^llama3\.3/, 'Llama 3.3'],
  [/^llama3\.2-vision/, 'Llama 3.2 Vision'],
  [/^llama3\.2/, 'Llama 3.2'],
  [/^llama3\.1/, 'Llama 3.1'],
  [/^llama3/, 'Llama 3'],
  [/^llama2/, 'Llama 2'],
  [/^llama/, 'Llama'],
  [/^gemma3/, 'Gemma 3'],
  [/^gemma2/, 'Gemma 2'],
  [/^gemma/, 'Gemma'],
  [/^deepseek-r1/, 'DeepSeek-R1'],
  [/^deepseek/, 'DeepSeek'],
  [/^phi4/, 'Phi-4'],
  [/^phi3\.5/, 'Phi-3.5'],
  [/^phi3/, 'Phi-3'],
  [/^phi/, 'Phi'],
  [/^mistral-nemo/, 'Mistral Nemo'],
  [/^mistral/, 'Mistral'],
  [/^mixtral/, 'Mixtral'],
  [/^gpt-oss/, 'GPT-OSS'],
  [/^granite3\.3/, 'Granite 3.3'],
  [/^granite/, 'Granite'],
  [/^smollm2/, 'SmolLM2'],
  [/^smollm/, 'SmolLM'],
  [/^nomic-embed-text/, 'Nomic Embed'],
  [/^mxbai-embed-large/, 'mxbai Embed'],
  [/^embeddinggemma/, 'EmbeddingGemma'],
  [/^llava/, 'LLaVA'],
  [/^codellama/, 'Code Llama'],
  [/^gpt2/, 'GPT-2'],
]

const SIZE_WORDS = ['large', 'medium', 'small', 'mini', 'tiny', 'nano']

function titleCase(s: string): string {
  return s.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

/** Bucket a parameter count (in billions) into a friendly size word. 8B → Medium. */
function sizeBucket(billions: number): string {
  if (billions < 2) return 'Tiny'
  if (billions < 5) return 'Small'
  if (billions < 15) return 'Medium'
  if (billions < 40) return 'Large'
  return 'Huge'
}

export interface FriendlyName {
  name: string
  subtext: string
}

// DEMO REBRAND (temporary, for the video): present specific Qwen models as
// "Sigmo". The underlying Ollama name is unchanged — we still pull/run
// qwen3:14b / qwen3:30b — only the display name + subtext are rebranded. Revert
// by deleting this map (and the early return below) + the catalog/logo edits.
const REBRAND: Record<string, FriendlyName> = {
  'qwen3:14b': { name: 'Sigmo 14B', subtext: 'sigmo:14b' },
  'qwen3:30b': { name: 'Sigmo 30B', subtext: 'sigmo:30b' },
}

/** "qwen3:8b-q4_K_M" → { name: "Qwen3 8B", subtext: "qwen3:8b-q4_K_M" }. */
export function friendlyModel(rawName: string, parameterSize?: string): FriendlyName {
  if (REBRAND[rawName]) return REBRAND[rawName]!
  const subtext = rawName
  // Drop a publisher namespace ("sadiq-bd/gpt2-large") for the display name.
  const base = rawName.includes('/') ? rawName.slice(rawName.indexOf('/') + 1) : rawName
  const [beforeTag, tag = ''] = base.split(':')
  const lower = beforeTag!.toLowerCase()

  let nice = ''
  for (const [re, label] of FAMILY) {
    if (re.test(lower)) {
      nice = label
      break
    }
  }
  if (!nice) nice = titleCase(beforeTag!)

  // Determine a numeric size in billions + an exact label, from the tag (":8b")
  // or the reported parameterSize. Embedding models report millions (e.g. 137M).
  let billions = NaN
  let exact = ''
  const tagB = tag.match(/(\d+(?:\.\d+)?)b\b/i)
  if (tagB) {
    billions = parseFloat(tagB[1]!)
    exact = `${tagB[1]}B`
  } else if (parameterSize) {
    const pm = parameterSize.match(/([\d.]+)\s*([BMK])/i)
    if (pm) {
      const unit = pm[2]!.toUpperCase()
      const n = parseFloat(pm[1]!)
      if (unit === 'B') {
        billions = n
        exact = `${Math.round(n)}B`
      } else {
        exact = `${Math.round(n)}${unit}`
      }
    }
  }
  const wordSize = SIZE_WORDS.find((w) => lower.includes(w))

  // "Qwen3 Large (8B)"; embedding "Nomic Embed (137M)"; "GPT-2 Large"; or bare.
  let name: string
  if (!Number.isNaN(billions)) name = `${nice} ${sizeBucket(billions)} (${exact})`
  else if (wordSize) name = `${nice} ${titleCase(wordSize)}`
  else if (exact) name = `${nice} (${exact})`
  else name = nice

  return { name, subtext }
}
