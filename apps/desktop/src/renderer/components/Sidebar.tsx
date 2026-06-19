import { useEffect, useMemo, useState } from 'react'
import { MessageSquare, Plus, Search, Trash2 } from 'lucide-react'
import type { ConversationSummary } from '@renegade/types'
import { StatusDot, cn, type DotTone } from '@renegade/ui'
import { useAppStore } from '../lib/store.js'
import { useConversationActions } from '../lib/hooks.js'
import { ModelLogo } from '../lib/modelLogo.js'

/** A conversation's model id is "provider:model" (e.g. "ollama:qwen3:14b").
 *  Pull out the model name so we can show its provider/model logo. */
function convModelName(id?: string): string | null {
  if (!id) return null
  const idx = id.indexOf(':')
  return idx === -1 ? id : id.slice(idx + 1)
}

const stateTone: Record<string, DotTone> = {
  running: 'ok',
  external: 'ok',
  starting: 'warn',
  downloading: 'warn',
  absent: 'idle',
  unknown: 'idle',
  error: 'error',
}

function startOfDay(ms: number): number {
  const d = new Date(ms)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

const GROUP_ORDER = ['Today', 'Yesterday', 'Previous 7 days', 'Previous 30 days', 'Older']

function bucketFor(updated: string): string {
  const today = startOfDay(Date.now())
  const days = Math.round((today - startOfDay(new Date(updated).getTime())) / 86_400_000)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days <= 7) return 'Previous 7 days'
  if (days <= 30) return 'Previous 30 days'
  return 'Older'
}

function groupConversations(items: ConversationSummary[]): [string, ConversationSummary[]][] {
  const buckets = new Map<string, ConversationSummary[]>()
  for (const c of items) {
    const key = bucketFor(c.updated)
    const arr = buckets.get(key) ?? []
    arr.push(c)
    buckets.set(key, arr)
  }
  return GROUP_ORDER.filter((g) => buckets.has(g)).map((g) => [g, buckets.get(g)!])
}

export function Sidebar() {
  const startNew = useAppStore((s) => s.startNewConversation)
  const conversations = useAppStore((s) => s.conversations)
  const activeId = useAppStore((s) => s.conversationId)
  const ollama = useAppStore((s) => s.ollama)
  const { refresh, open, remove } = useConversationActions()
  const [query, setQuery] = useState('')

  useEffect(() => {
    void refresh()
  }, [refresh])

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase()
    const filtered = q
      ? conversations.filter((c) => c.title.toLowerCase().includes(q))
      : conversations
    return groupConversations(filtered)
  }, [conversations, query])

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-stone-200/70 bg-stone-100/40">
      <div className="app-drag h-11" />

      <div className="space-y-2 px-3">
        <button
          type="button"
          onClick={startNew}
          className="app-no-drag flex w-full items-center gap-2 rounded-lg border border-stone-200 bg-white/80 px-3 py-2 text-sm font-medium text-stone-700 shadow-sm transition hover:bg-white"
        >
          <Plus className="h-4 w-4" /> New chat
        </button>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chats"
            className="w-full rounded-lg border border-transparent bg-stone-200/50 py-1.5 pl-8 pr-2 text-sm text-stone-700 outline-none transition focus:border-stone-300 focus:bg-white"
          />
        </div>
      </div>

      <div className="mt-2 flex-1 overflow-y-auto px-2 pb-2">
        {grouped.length === 0 && (
          <p className="px-3 py-2 text-sm text-stone-400">
            {conversations.length === 0 ? 'No chats yet.' : 'No matches.'}
          </p>
        )}
        {grouped.map(([label, items]) => (
          <div key={label} className="mb-2">
            <div className="px-3 py-1 text-xs font-medium uppercase tracking-wide text-stone-400">
              {label}
            </div>
            {items.map((c) => (
              <div
                key={c.id}
                className={cn(
                  'group relative rounded-lg text-sm transition',
                  c.id === activeId ? 'bg-stone-200/70' : 'hover:bg-stone-200/40',
                )}
              >
                {/* The button fills the whole row (padding included) so a click
                    anywhere on the item selects it — not just on the text. */}
                <button
                  type="button"
                  onClick={() => void open(c.id)}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 pr-8 text-left text-stone-700"
                  title={c.title}
                >
                  {convModelName(c.model) ? (
                    <ModelLogo name={convModelName(c.model)!} size={16} />
                  ) : (
                    <MessageSquare className="h-4 w-4 shrink-0 text-stone-300" />
                  )}
                  <span className="truncate">{c.title}</span>
                </button>
                {/* Overlaid as a sibling (buttons can't nest); stops propagation
                    so deleting doesn't also select. */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    void remove(c.id)
                  }}
                  aria-label="Delete chat"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-stone-400 opacity-0 transition hover:bg-stone-300/50 hover:text-rose-600 group-hover:opacity-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2 border-t border-stone-200/70 px-4 py-3 text-xs text-stone-500">
        <StatusDot
          tone={stateTone[ollama.state] ?? 'idle'}
          pulse={ollama.state === 'downloading' || ollama.state === 'starting'}
        />
        <span className="capitalize">Ollama: {ollama.state}</span>
        {ollama.state === 'downloading' && <span>· {ollama.downloadPercent ?? 0}%</span>}
      </div>
    </aside>
  )
}
