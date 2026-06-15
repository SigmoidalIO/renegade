import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Paperclip, Square, X } from 'lucide-react'
import type { FileUIPart } from 'ai'
import { cn } from '@renegade/ui'
import { fileToFilePart } from '../lib/util.js'

export function Composer({
  streaming,
  disabled,
  canAttach,
  placeholder,
  onSend,
  onStop,
}: {
  streaming: boolean
  disabled?: boolean
  /** Whether the selected model supports image input (vision). */
  canAttach: boolean
  placeholder?: string
  onSend: (text: string, files: FileUIPart[]) => void
  onStop: () => void
}) {
  const [text, setText] = useState('')
  const [attachments, setAttachments] = useState<FileUIPart[]>([])
  const ref = useRef<HTMLTextAreaElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`
  }, [text])

  async function addFiles(list: FileList | null) {
    if (!list || list.length === 0) return
    const parts = await Promise.all(Array.from(list).map(fileToFilePart))
    setAttachments((prev) => [...prev, ...parts])
  }

  function submit() {
    const value = text.trim()
    if ((!value && attachments.length === 0) || disabled) return
    onSend(value, attachments)
    setText('')
    setAttachments([])
  }

  return (
    <div className="mx-auto w-full max-w-3xl">
      {attachments.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {attachments.map((a, i) => (
            <div
              key={i}
              className="group relative h-16 w-16 overflow-hidden rounded-lg border border-stone-300 bg-white"
            >
              {a.mediaType.startsWith('image/') ? (
                <img src={a.url} alt={a.filename ?? ''} className="h-full w-full object-cover" />
              ) : (
                <span className="flex h-full w-full items-center justify-center px-1 text-center text-[9px] text-stone-500">
                  {a.filename}
                </span>
              )}
              <button
                type="button"
                onClick={() => setAttachments((prev) => prev.filter((_, j) => j !== i))}
                className="absolute right-0.5 top-0.5 rounded-full bg-stone-800/80 p-0.5 text-white opacity-0 transition group-hover:opacity-100"
                aria-label="Remove attachment"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div
        className={cn(
          'flex items-end gap-1.5 rounded-3xl border border-stone-300/70 bg-white px-2 py-2 shadow-sm transition-colors focus-within:border-stone-400',
          disabled && 'opacity-60',
        )}
      >
        {/* Attach button — disabled (greyed) when the model lacks vision. */}
        <div className="group relative">
          <button
            type="button"
            disabled={!canAttach || disabled}
            onClick={() => fileInput.current?.click()}
            aria-label="Attach image"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-stone-500 transition enabled:hover:bg-stone-100 disabled:cursor-not-allowed disabled:text-stone-300"
          >
            <Paperclip className="h-[18px] w-[18px]" />
          </button>
          {!canAttach && (
            <span className="pointer-events-none absolute bottom-full left-0 mb-1.5 hidden whitespace-nowrap rounded-md bg-stone-800 px-2 py-1 text-xs text-white group-hover:block">
              This model does not support files.
            </span>
          )}
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              void addFiles(e.target.files)
              e.target.value = ''
            }}
          />
        </div>

        <textarea
          ref={ref}
          rows={1}
          value={text}
          disabled={disabled}
          placeholder={placeholder ?? 'Message Renegade…'}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              submit()
            }
          }}
          className="max-h-[220px] flex-1 resize-none bg-transparent px-1 py-1.5 text-[15px] leading-relaxed text-stone-800 outline-none placeholder:text-stone-400"
        />

        {streaming ? (
          <button
            type="button"
            onClick={onStop}
            aria-label="Stop"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-stone-800 text-stone-50 transition hover:bg-stone-700"
          >
            <Square className="h-4 w-4 fill-current" />
          </button>
        ) : (
          <button
            type="button"
            onClick={submit}
            disabled={(!text.trim() && attachments.length === 0) || disabled}
            aria-label="Send"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-stone-800 text-stone-50 transition enabled:hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ArrowUp className="h-5 w-5" />
          </button>
        )}
      </div>
      <p className="mt-2 text-center text-xs text-stone-400">
        Renegade runs open models on your machine. Generations may be imperfect.
      </p>
    </div>
  )
}
