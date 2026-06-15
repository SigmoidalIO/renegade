import type { ComponentType } from 'react'
// Deep-import ONLY the leaf SVG components (Color/Mono). They import just
// react + a local hook/style — NOT the brand index (which pulls in
// Combine/Avatar → features/* → antd). This keeps the bundle antd-free.
import QwenColor from '@lobehub/icons/es/Qwen/components/Color'
import MetaColor from '@lobehub/icons/es/Meta/components/Color'
import DeepSeekColor from '@lobehub/icons/es/DeepSeek/components/Color'
import GemmaColor from '@lobehub/icons/es/Gemma/components/Color'
import MistralColor from '@lobehub/icons/es/Mistral/components/Color'
import MicrosoftColor from '@lobehub/icons/es/Microsoft/components/Color'
import HuggingFaceColor from '@lobehub/icons/es/HuggingFace/components/Color'
import OpenAIMono from '@lobehub/icons/es/OpenAI/components/Mono'
import IBMMono from '@lobehub/icons/es/IBM/components/Mono'
import { cn } from '@renegade/ui'
import sigmoidalLogo from '../assets/sigmoidal.png'

/** Sigmoidal's own model on Ollama (the recommended default). */
export const SIGMO_MODEL = 'qwen3:14b'

// DEMO REBRAND (temporary): these Qwen models are presented as "Sigmo", so they
// wear the Sigmo house mark too (see lib/modelName.ts REBRAND). Revert together.
const REBRAND_SIGMO = new Set(['qwen3:14b', 'qwen3:30b'])

type IconType = ComponentType<{ size?: number }>
interface LogoDef {
  Icon: IconType
  /** Mono icons paint with currentColor — tint them. */
  mono?: boolean
}

// Raw-name (family) → brand logo. Order mirrors lib/modelName.ts (most specific
// first). Embedding models (nomic, mxbai) have no brand mark → monogram fallback.
const LOGOS: [RegExp, LogoDef][] = [
  [/^qwen/, { Icon: QwenColor }],
  [/^(llama|codellama|llava)/, { Icon: MetaColor }],
  [/^deepseek/, { Icon: DeepSeekColor }],
  [/^(embeddinggemma|gemma)/, { Icon: GemmaColor }],
  [/^(mistral|mixtral)/, { Icon: MistralColor }],
  [/^(gpt-oss|gpt2)/, { Icon: OpenAIMono, mono: true }],
  [/^phi/, { Icon: MicrosoftColor }],
  [/^granite/, { Icon: IBMMono, mono: true }],
  [/^smollm/, { Icon: HuggingFaceColor }],
]

function familyBase(name: string): string {
  const noNs = name.includes('/') ? name.slice(name.indexOf('/') + 1) : name
  return noNs.split(':')[0]!.toLowerCase()
}

/** Sigmo's house mark — the actual Sigmoidal app icon (teal + sigmoid curve). */
function SigmoMark({ size = 18 }: { size?: number }) {
  return (
    <img
      src={sigmoidalLogo}
      alt="Sigmo"
      width={size}
      height={size}
      className="rounded-[5px]"
      style={{ width: size, height: size }}
    />
  )
}

/** First-letter badge for families without a brand logo. */
function Monogram({ raw, size = 18 }: { raw: string; size?: number }) {
  const letter = (familyBase(raw)[0] ?? '?').toUpperCase()
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect width="24" height="24" rx="6" className="fill-stone-200" />
      <text x="12" y="16" textAnchor="middle" fontSize="12" fontWeight="600" className="fill-stone-500">
        {letter}
      </text>
    </svg>
  )
}

/**
 * A model's company/brand logo. The Sigmoidal `sigmo` model gets the house mark;
 * everything else maps to its vendor logo (or a monogram fallback).
 */
export function ModelLogo({ name, size = 18 }: { name: string; size?: number }) {
  const base = familyBase(name)
  // Sigmoidal's own model (any `sigmoidal-io/sigmo` tag, or a rebranded one) → house mark.
  if (name === SIGMO_MODEL || base === 'sigmo' || REBRAND_SIGMO.has(name)) {
    return (
      <span className="inline-flex shrink-0">
        <SigmoMark size={size} />
      </span>
    )
  }
  for (const [re, def] of LOGOS) {
    if (re.test(base)) {
      const { Icon, mono } = def
      return (
        <span className={cn('inline-flex shrink-0 items-center justify-center', mono && 'text-stone-700')}>
          <Icon size={size} />
        </span>
      )
    }
  }
  return (
    <span className="inline-flex shrink-0">
      <Monogram raw={name} size={size} />
    </span>
  )
}
