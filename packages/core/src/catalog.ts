import { CatalogModel } from '@renegade/types'

/**
 * Curated, offline-first Ollama model store. ollamadb.dev (the only "browse all"
 * API) is dead/abandoned as of 2026-06, so this bundled list IS the store, plus
 * a free-text "pull anything" box for power users. Names verified against
 * ollama.com/library (June 2026); sizes are the default Q4-class download sizes.
 */
const RAW = [
  // — Sigmoidal's house models (recommended default) —
  {
    name: 'qwen3:14b',
    displayName: 'Sigmo 14B',
    description:
      "Sigmoidal's own model — a reasoning-tuned assistant from their R&D team. Our pick for most tasks, with tool-calling and step-by-step reasoning.",
    sizeLabel: '9.3 GB',
    parameterSize: '14B',
    family: 'sigmo',
    capabilities: ['tools', 'thinking'],
    recommended: true,
  },
  {
    name: 'qwen3:30b',
    displayName: 'Sigmo 30B',
    description:
      "Sigmoidal's larger model — a mixture-of-experts build for deeper reasoning on demanding work, with tool-calling. Needs more memory.",
    sizeLabel: '19 GB',
    parameterSize: '30B',
    family: 'sigmo',
    capabilities: ['tools', 'thinking'],
    recommended: true,
  },
  // — tiny (1–3B) —
  {
    name: 'llama3.2:1b',
    displayName: 'Llama 3.2 1B',
    description: 'Tiny, ultra-fast Llama for on-device chat, drafting, and classification (128K context).',
    sizeLabel: '1.3 GB',
    parameterSize: '1B',
    family: 'llama',
    capabilities: ['tools'],
  },
  {
    name: 'llama3.2:3b',
    displayName: 'Llama 3.2 3B',
    description: "Meta's compact, capable 3B with tool-calling and a 128K context — a great fast default.",
    sizeLabel: '2.0 GB',
    parameterSize: '3B',
    family: 'llama',
    capabilities: ['tools'],
    recommended: true,
  },
  {
    name: 'gemma3:1b',
    displayName: 'Gemma 3 1B',
    description: "Google's tiny Gemma 3 text model — snappy for chat and summarization.",
    sizeLabel: '815 MB',
    parameterSize: '1B',
    family: 'gemma3',
    capabilities: [],
  },
  {
    name: 'smollm2:1.7b',
    displayName: 'SmolLM2 1.7B',
    description: "Hugging Face's efficient small model tuned for on-device instruction following.",
    sizeLabel: '1.8 GB',
    parameterSize: '1.7B',
    family: 'smollm2',
    capabilities: ['tools'],
  },
  // — small (7–9B) —
  {
    name: 'llama3.1:8b',
    displayName: 'Llama 3.1 8B',
    description: "Meta's widely-used 8B workhorse with reliable tool-calling and a 128K context.",
    sizeLabel: '4.9 GB',
    parameterSize: '8B',
    family: 'llama',
    capabilities: ['tools'],
  },
  {
    name: 'mistral:7b',
    displayName: 'Mistral 7B',
    description: 'Efficient, fast 7B (v0.3) with function-calling support and a 32K context.',
    sizeLabel: '4.4 GB',
    parameterSize: '7B',
    family: 'mistral',
    capabilities: ['tools'],
  },
  {
    name: 'granite3.3:8b',
    displayName: 'Granite 3.3 8B',
    description: "IBM's enterprise 8B tuned for reasoning, instruction-following, and tool use (128K).",
    sizeLabel: '4.9 GB',
    parameterSize: '8B',
    family: 'granite',
    capabilities: ['tools'],
  },
  {
    name: 'deepseek-r1:8b',
    displayName: 'DeepSeek-R1 8B',
    description: 'Accessible DeepSeek-R1 reasoning model that shows its chain-of-thought.',
    sizeLabel: '5.2 GB',
    parameterSize: '8B',
    family: 'deepseek-r1',
    capabilities: ['tools', 'thinking'],
    recommended: true,
  },
  // — medium (12–24B) —
  {
    name: 'phi4:14b',
    displayName: 'Phi-4 14B',
    description: "Microsoft's 14B with strong reasoning and math performance for its size.",
    sizeLabel: '9.1 GB',
    parameterSize: '14B',
    family: 'phi',
    capabilities: [],
  },
  {
    name: 'gpt-oss:20b',
    displayName: 'GPT-OSS 20B',
    description: "OpenAI's open-weight 20B built for reasoning and agentic, tool-using workflows.",
    sizeLabel: '14 GB',
    parameterSize: '20B',
    family: 'gpt-oss',
    capabilities: ['tools', 'thinking'],
    recommended: true,
  },
  // — large (27–70B) —
  {
    name: 'deepseek-r1:32b',
    displayName: 'DeepSeek-R1 32B',
    description: 'Larger DeepSeek-R1 for stronger step-by-step reasoning on math, code, and analysis.',
    sizeLabel: '20 GB',
    parameterSize: '32B',
    family: 'deepseek-r1',
    capabilities: ['tools', 'thinking'],
  },
  {
    name: 'llama3.3:70b',
    displayName: 'Llama 3.3 70B',
    description: "Meta's flagship 70B rivaling 405B-class quality, with tool-calling and 128K context.",
    sizeLabel: '43 GB',
    parameterSize: '70B',
    family: 'llama',
    capabilities: ['tools'],
  },
  // — vision —
  {
    name: 'gemma3:4b',
    displayName: 'Gemma 3 4B (vision)',
    description: 'Compact multimodal Gemma 3 handling both text and images on a single GPU.',
    sizeLabel: '3.3 GB',
    parameterSize: '4B',
    family: 'gemma3',
    capabilities: ['vision'],
  },
  {
    name: 'llama3.2-vision:11b',
    displayName: 'Llama 3.2 Vision 11B',
    description: "Meta's instruction-tuned multimodal model for image reasoning and captioning.",
    sizeLabel: '7.8 GB',
    parameterSize: '11B',
    family: 'llama-vision',
    capabilities: ['vision'],
  },
  {
    name: 'gemma3:27b',
    displayName: 'Gemma 3 27B (vision)',
    description: "Google's flagship single-GPU Gemma 3 — multimodal with a 128K context.",
    sizeLabel: '17 GB',
    parameterSize: '27B',
    family: 'gemma3',
    capabilities: ['vision'],
  },
  // — embedding (for future local memory / RAG) —
  {
    name: 'nomic-embed-text',
    displayName: 'Nomic Embed Text',
    description: 'High-performing open text-embedding model with a large context — a popular RAG default.',
    sizeLabel: '274 MB',
    parameterSize: '137M',
    family: 'nomic-embed',
    capabilities: ['embedding'],
    recommended: true,
  },
  {
    name: 'mxbai-embed-large',
    displayName: 'mxbai Embed Large',
    description: 'State-of-the-art large embedding model from mixedbread.ai for semantic search.',
    sizeLabel: '670 MB',
    parameterSize: '335M',
    family: 'mxbai-embed',
    capabilities: ['embedding'],
  },
  {
    name: 'embeddinggemma',
    displayName: 'EmbeddingGemma 300M',
    description: "Google's compact 300M embedding model for fast on-device retrieval.",
    sizeLabel: '622 MB',
    parameterSize: '300M',
    family: 'gemma-embed',
    capabilities: ['embedding'],
  },
]

export const CURATED_CATALOG: CatalogModel[] = RAW.map((m) => CatalogModel.parse(m))
