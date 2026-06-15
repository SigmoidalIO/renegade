/** The three staggered pulsing dots, shared by the standalone working indicator
 *  and the live "Thinking" reasoning header. */
export function ThinkingDots() {
  return (
    <span className="flex items-center gap-1" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="rg-thinking-dot h-1.5 w-1.5 rounded-full bg-stone-400"
          style={{ animationDelay: `${i * 0.16}s` }}
        />
      ))}
    </span>
  )
}

/** Shown elapsed time, once the wait passes ~1s — a number that climbs so a slow
 *  response reads as working, not frozen (also covers prefers-reduced-motion,
 *  where the dots don't animate). */
export function ThinkingSeconds({ seconds }: { seconds?: number }) {
  if (seconds === undefined || seconds < 1) return null
  return <span className="tabular-nums text-stone-400/70">{seconds}s</span>
}

/**
 * Shown while the model is working but hasn't produced visible output yet — the
 * gap after sending (model load + prompt eval, before the first token) and right
 * after a tool call. Labels the state "Thinking" with pulsing dots and a ticking
 * elapsed counter (driven by the caller so it stays continuous as this indicator
 * hands off to the live reasoning header).
 */
export function ThinkingIndicator({ label = 'Thinking', seconds }: { label?: string; seconds?: number }) {
  return (
    <div
      className="flex items-center gap-2 py-1 font-sans text-xs font-medium text-stone-400"
      role="status"
      aria-label={label}
    >
      <span>{label}</span>
      <ThinkingDots />
      <ThinkingSeconds seconds={seconds} />
    </div>
  )
}
