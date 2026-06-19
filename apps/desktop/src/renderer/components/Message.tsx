import { useState } from 'react'
import { Streamdown, type MathPlugin } from 'streamdown'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import { ChevronRight } from 'lucide-react'
import type { UIMessage } from 'ai'
import { cn } from '@renegade/ui'
import { ThinkingDots, ThinkingIndicator, ThinkingSeconds } from './ThinkingIndicator.js'
import { ImageViewer } from './ImageViewer.js'
import { ToolCall, isDynamicToolPart, type DynamicToolPart, type OnApproval } from './ToolCall.js'

// KaTeX math rendering. Streamdown's plugin slot integrates it with sanitization
// (so katex output isn't stripped). Stable module-level object.
const mathPlugin: MathPlugin = {
  name: 'katex',
  type: 'math',
  remarkPlugin: remarkMath,
  rehypePlugin: [rehypeKatex, { throwOnError: false }],
}

// Models use varied math delimiters and also write dollar amounts. remend/KaTeX
// only know `$`/`$$`, so we (a) protect real inline-math spans, (b) escape lone
// `$` currency so two prices don't get paired into a slanted "equation", then
// (c) normalize \[..\] and \(..\) → $$/$.
const MATH_PLACEHOLDER = /RNGMATH(\d+)RNGMATH/g
function normalizeMath(s: string): string {
  // (a) Protect well-formed inline math ($…$ whose body has a \command, =/^/_/{},
  // or an operator between operands) so the currency escape below can't break a
  // DIGIT-LEADING one like "$2 + 2 = 4$" (whose opening `$` looks like currency).
  // Edges must be non-space, per math convention.
  const spans: string[] = []
  let out = s.replace(/\$(?!\s)([^$\n]+?)(?<!\s)\$/g, (m, body: string) => {
    const mathy = /\\[a-zA-Z]|[=^_{}]|[\dA-Za-z)]\s*[+\-*/]\s*[\dA-Za-z(\\]/.test(body)
    if (!mathy) return m
    spans.push(m)
    return `RNGMATH${spans.length - 1}RNGMATH`
  })
  // (b) A lone `$` immediately before a digit = currency → escape it (e.g.
  // "$12B → $41B"). Protected math (now placeholders) is untouched. The rare
  // casualty is bare digit-led math with no operator, e.g. "$2x$".
  out = out.replace(/(?<![\\$])\$(?=\d)/g, '\\$')
  out = out.replace(MATH_PLACEHOLDER, (_m, i: string) => spans[Number(i)]!)
  // (c) \[..\] → $$..$$ (display), \(..\) → $..$ (inline).
  return out
    .replace(/\\\[([\s\S]*?)\\\]/g, (_m, body: string) => `$$${body}$$`)
    .replace(/\\\(([\s\S]*?)\\\)/g, (_m, body: string) => `$${body}$`)
}

// Rendered statically (always visible, never re-animated). The smooth reveal
// comes from the daemon's smoothStream word cadence; the subtle fade is applied
// ONCE per message at the container level (see `.rg-msg-fade`) — never per word,
// because Streamdown's per-word animation re-fires whenever a markdown block
// re-renders during streaming, which looked like many words animating at once.
function AssistantMarkdown({ text }: { text: string }) {
  return (
    <Streamdown
      parseIncompleteMarkdown
      shikiTheme={['github-light', 'github-dark']}
      plugins={{ math: mathPlugin }}
      controls={{ code: { copy: true, download: false }, table: false }}
      // Disable Streamdown's in-app "Open external link?" confirmation modal.
      // With it off, links render as plain <a target="_blank">, which the main
      // process routes straight to the OS browser via shell.openExternal.
      linkSafety={{ enabled: false }}
    >
      {normalizeMath(text)}
    </Streamdown>
  )
}

interface ImageAttachment {
  url: string
  filename?: string
}

type BodyItem =
  | { kind: 'reasoning'; text: string }
  | { kind: 'text'; text: string }
  | { kind: 'tool'; part: DynamicToolPart }

/** Split a message's parts into an ORDERED body (reasoning blocks, text, tool
 *  calls — kept in stream order so thinking BEFORE vs AFTER a tool call stays a
 *  separate block), plus the full answer text and images. Adjacent same-kind
 *  parts merge so one phase isn't fragmented into many items. */
function collect(m: UIMessage): {
  text: string
  body: BodyItem[]
  images: ImageAttachment[]
} {
  let text = ''
  const body: BodyItem[] = []
  const images: ImageAttachment[] = []
  for (const p of m.parts ?? []) {
    if (p.type === 'reasoning') {
      const r = (p as { text?: string }).text ?? ''
      const last = body[body.length - 1]
      if (last?.kind === 'reasoning') last.text += r
      else body.push({ kind: 'reasoning', text: r })
    } else if (p.type === 'text') {
      const t = (p as { text?: string }).text ?? ''
      text += t
      const last = body[body.length - 1]
      if (last?.kind === 'text') last.text += t
      else body.push({ kind: 'text', text: t })
    } else if (p.type === 'file') {
      const fp = p as { mediaType?: string; url?: string; filename?: string }
      if (fp.mediaType?.startsWith('image/') && fp.url) {
        images.push({ url: fp.url, filename: fp.filename })
      }
    } else if (isDynamicToolPart(p)) {
      body.push({ kind: 'tool', part: p })
    }
  }
  return { text, body, images }
}

/** First sentence of the latest paragraph of a thought — a quiet live "peek" so
 *  the collapsed disclosure shows what the model is mulling now, not a wall of
 *  streaming text. Advances as each new paragraph arrives. */
function peekThought(text: string): string {
  const paras = text
    .split(/\n\s*\n/)
    .map((s) => s.trim())
    .filter(Boolean)
  const cur = paras[paras.length - 1] ?? ''
  const sentence = cur.match(/^[\s\S]*?[.!?](?=\s|$)/)?.[0]?.trim() ?? cur
  return sentence.length > 160 ? `${sentence.slice(0, 160).trimEnd()}…` : sentence
}

/** Collapsible chain-of-thought. Collapsed BY DEFAULT — while thinking it shows
 *  a one-line peek (the latest paragraph's opening) rather than the full stream;
 *  expand to watch the live thoughts. Each block is independent (so thinking
 *  before and after a tool call are separate disclosures). */
function Reasoning({
  text,
  thinking,
  seconds,
}: {
  text: string
  thinking: boolean
  seconds?: number
}) {
  const [open, setOpen] = useState(false)

  return (
    <div className="mb-3">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex max-w-full items-center gap-1.5 font-sans text-xs font-medium text-stone-400 transition hover:text-stone-600"
      >
        <ChevronRight className={cn('h-3.5 w-3.5 shrink-0 transition-transform', open && 'rotate-90')} />
        {thinking ? (
          // Live: keep the dots animating and the timer climbing through the
          // articulated thinking (matches the post-send indicator, continuous).
          <>
            <span>Thinking</span>
            <ThinkingDots />
            <ThinkingSeconds seconds={seconds} />
          </>
        ) : (
          'Thought process'
        )}
      </button>
      {open ? (
        <div className="mt-2 whitespace-pre-wrap border-l-2 border-stone-200 pl-3 font-sans text-[13px] leading-relaxed text-stone-400">
          {text}
        </div>
      ) : thinking && text.trim() ? (
        <div className="mt-1 line-clamp-1 pl-5 font-sans text-xs italic text-stone-400/80">
          {peekThought(text)} …
        </div>
      ) : null}
    </div>
  )
}

export function Message({
  message,
  onApproval,
  active = false,
  thinkingSeconds,
}: {
  message: UIMessage
  onApproval?: OnApproval
  /** This is the last message and a response is still streaming. */
  active?: boolean
  /** Continuous elapsed-seconds for the in-flight turn (for the live indicators). */
  thinkingSeconds?: number
}) {
  const { text, body, images } = collect(message)
  const [viewer, setViewer] = useState<ImageAttachment | null>(null)

  if (message.role === 'user') {
    return (
      <div className="rg-msg-fade flex flex-col items-end gap-1.5">
        {images.length > 0 && (
          <div className="flex flex-wrap justify-end gap-1.5">
            {images.map((img, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setViewer(img)}
                className="overflow-hidden rounded-xl border border-stone-200 transition hover:opacity-90"
                title="Click to view"
              >
                <img
                  src={img.url}
                  alt={img.filename ?? ''}
                  className="max-h-48 cursor-zoom-in object-cover"
                />
              </button>
            ))}
          </div>
        )}
        {viewer && (
          <ImageViewer src={viewer.url} filename={viewer.filename} onClose={() => setViewer(null)} />
        )}
        {text && (
          <div className="max-w-[80%] whitespace-pre-wrap break-words rounded-2xl bg-stone-800 px-4 py-2.5 text-[15px] leading-relaxed text-stone-50">
            {text}
          </div>
        )}
      </div>
    )
  }

  const lastIdx = body.length - 1
  // Show the "working…" dots while streaming whenever nothing is visibly
  // generating: at the very start, or right after a tool call (before the answer
  // streams). A trailing reasoning block shows "Thinking…" + its peek instead.
  const lastIsTool = body[lastIdx]?.kind === 'tool'
  const working = active && (lastIsTool || body.length === 0)

  return (
    <div className="rg-msg-fade renegade-assistant font-serif text-[17px] leading-[1.55] text-stone-800">
      {body.map((item, i) =>
        item.kind === 'reasoning' ? (
          // "thinking" only for the trailing block while streaming; earlier
          // blocks (before a tool call) are finished → collapsed "Thought process".
          <Reasoning
            key={i}
            text={item.text}
            thinking={active && i === lastIdx}
            seconds={thinkingSeconds}
          />
        ) : item.kind === 'tool' ? (
          <ToolCall key={i} part={item.part} onApproval={onApproval} />
        ) : item.text.trim() ? (
          <AssistantMarkdown key={i} text={item.text} />
        ) : null,
      )}
      {working && <ThinkingIndicator seconds={thinkingSeconds} />}
    </div>
  )
}
