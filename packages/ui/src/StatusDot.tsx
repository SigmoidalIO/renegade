import { cn } from './cn.js'

export type DotTone = 'ok' | 'warn' | 'error' | 'idle'

const toneClass: Record<DotTone, string> = {
  ok: 'bg-emerald-500',
  warn: 'bg-amber-500',
  error: 'bg-rose-500',
  idle: 'bg-stone-400',
}

/** A small colored status dot with an optional soft pulse. */
export function StatusDot({
  tone = 'idle',
  pulse = false,
  className,
}: {
  tone?: DotTone
  pulse?: boolean
  className?: string
}) {
  return (
    <span className={cn('relative inline-flex h-2.5 w-2.5', className)}>
      {pulse && (
        <span
          className={cn(
            'absolute inline-flex h-full w-full animate-ping rounded-full opacity-60',
            toneClass[tone],
          )}
        />
      )}
      <span className={cn('relative inline-flex h-2.5 w-2.5 rounded-full', toneClass[tone])} />
    </span>
  )
}
