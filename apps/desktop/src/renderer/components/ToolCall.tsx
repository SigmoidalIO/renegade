import { useState } from 'react'
import { AlertCircle, Ban, ChevronRight, Globe, Loader2, Search, Wrench } from 'lucide-react'
import { cn } from '@renegade/ui'

/** A dynamic-tool UI part from useChat (MCP tools surface as these). */
export interface DynamicToolPart {
  type: 'dynamic-tool'
  toolName: string
  toolCallId: string
  state:
    | 'input-streaming'
    | 'input-available'
    | 'approval-requested'
    | 'approval-responded'
    | 'output-available'
    | 'output-error'
    | 'output-denied'
    | string
  input?: unknown
  output?: unknown
  errorText?: string
  approval?: { id: string; approved?: boolean }
}

export type OnApproval = (
  id: string,
  approved: boolean,
  opts?: { always?: boolean; toolName?: string },
) => void

export function isDynamicToolPart(p: { type: string }): p is DynamicToolPart {
  return p.type === 'dynamic-tool'
}

/** Real web-search/fetch tools get friendly "the web" phrasing; everything else
 *  is named explicitly (so `linkedin_search_people` doesn't read "the web"). */
const WEB_TOOLS = new Set([
  'web_search_exa',
  'web_fetch_exa',
  'tavily_search',
  'tavily_extract',
  'tavily_crawl',
  'tavily_map',
])

/** State-aware label. Web tools read "Searching the web…"/"Searched the web";
 *  any other tool shows its name: "Calling linkedin_search_people",
 *  "Called linkedin_search_people", "Failed: linkedin_search_people". */
function describe(
  toolName: string,
  input: unknown,
  state: string,
  failed: boolean,
  denied: boolean,
): { label: string; tool?: string; detail: string } {
  const inp = (input ?? {}) as Record<string, unknown>
  const detail =
    typeof inp.query === 'string' ? inp.query : typeof inp.url === 'string' ? inp.url : ''
  const running = ['input-streaming', 'input-available', 'approval-responded'].includes(state)

  if (WEB_TOOLS.has(toolName)) {
    const fetchish = /fetch|extract/i.test(toolName)
    const crawl = /crawl|map/i.test(toolName)
    const present = fetchish ? 'Read a page' : crawl ? 'Crawl the web' : 'Search the web'
    const gerund = fetchish ? 'Reading a page' : crawl ? 'Crawling the web' : 'Searching the web'
    const past = fetchish ? 'Read a page' : crawl ? 'Crawled the web' : 'Searched the web'
    let label = past
    if (state === 'approval-requested') label = `${present}?`
    else if (denied) label = `${present} — denied`
    else if (running) label = `${gerund}…`
    else if (failed) label = `${past} — failed`
    return { label, detail }
  }

  // Generic tool — name it.
  let label = 'Called'
  if (state === 'approval-requested') label = 'Run'
  else if (denied) label = 'Denied:'
  else if (running) label = 'Calling'
  else if (failed) label = 'Failed:'
  return { label, tool: toolName, detail }
}

/** MCP tools report failures as a normal result with `isError: true` (not the
 *  `output-error` transport state), so check both. */
function isErrorOutput(output: unknown): boolean {
  return (
    !!output && typeof output === 'object' && (output as { isError?: unknown }).isError === true
  )
}

/** Pull readable text + any source URLs out of an MCP tool result. */
function renderableOutput(output: unknown): { text: string; urls: string[] } {
  let text = ''
  if (typeof output === 'string') text = output
  else if (output && typeof output === 'object') {
    const o = output as { content?: Array<{ type?: string; text?: string }> }
    if (Array.isArray(o.content)) text = o.content.map((c) => c.text ?? '').join('\n')
    else text = JSON.stringify(output, null, 2)
  }
  const urls = Array.from(new Set(text.match(/https?:\/\/[^\s")]+/g) ?? [])).slice(0, 8)
  return { text: text.slice(0, 4000), urls }
}

export function ToolCall({ part, onApproval }: { part: DynamicToolPart; onApproval?: OnApproval }) {
  const [open, setOpen] = useState(false)
  // The user denied this call — the AI SDK's terminal 'output-denied' state (and
  // approval.approved===false). It never ran, so show a distinct red "denied"
  // state, not a success ("Searched the web") or a failure.
  const denied = part.state === 'output-denied' || part.approval?.approved === false
  const error = !denied && (part.state === 'output-error' || isErrorOutput(part.output))
  const errorLike = denied || error
  const { label, tool, detail } = describe(part.toolName, part.input, part.state, error, denied)
  const awaitingApproval = part.state === 'approval-requested'
  const running =
    !denied &&
    (part.state === 'input-streaming' ||
      part.state === 'input-available' ||
      part.state === 'approval-responded')
  const out = part.state === 'output-available' && !errorLike ? renderableOutput(part.output) : null
  const errorMessage = denied
    ? 'You denied this tool call request — it was not run.'
    : error
      ? part.errorText || renderableOutput(part.output).text || 'Tool call failed.'
      : ''
  // Only completed/failed/denied calls have something to reveal — show the
  // chevron and allow toggling only then.
  const expandable = (errorLike && !!errorMessage) || !!(out && (out.urls.length > 0 || out.text))

  return (
    // Frameless, subtle disclosure (matches the "Thought process" reasoning row):
    // a quiet "Searched the web" line you can click to reveal the result.
    <div className="my-2 font-sans text-sm">
      <button
        type="button"
        onClick={() => expandable && setOpen((o) => !o)}
        className={cn(
          'group flex max-w-full items-center gap-1.5 text-xs font-medium transition',
          errorLike ? 'text-rose-500 hover:text-rose-600' : 'text-stone-400 hover:text-stone-600',
          expandable ? 'cursor-pointer' : 'cursor-default',
        )}
      >
        {denied ? (
          <Ban className="h-3.5 w-3.5 shrink-0 text-rose-500" />
        ) : running ? (
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
        ) : error ? (
          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-500" />
        ) : WEB_TOOLS.has(part.toolName) ? (
          <Search className="h-3.5 w-3.5 shrink-0" />
        ) : (
          <Wrench className="h-3.5 w-3.5 shrink-0" />
        )}
        <span className="truncate">
          {label}
          {tool && (
            <code className="ml-1 rounded bg-stone-100 px-1 py-0.5 font-mono text-[11px] text-stone-600">
              {tool}
            </code>
          )}
          {detail && <span className="text-stone-300 group-hover:text-stone-400"> · {detail}</span>}
        </span>
        {expandable && (
          <ChevronRight className={cn('h-3.5 w-3.5 shrink-0 transition-transform', open && 'rotate-90')} />
        )}
      </button>

      {awaitingApproval && part.approval && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-xs text-stone-500">Allow this tool to run?</span>
          <button
            type="button"
            onClick={() => onApproval?.(part.approval!.id, false)}
            className="rounded-md px-2.5 py-1 text-xs font-medium text-stone-600 transition hover:bg-stone-200/70"
          >
            Deny
          </button>
          <button
            type="button"
            onClick={() => onApproval?.(part.approval!.id, true, { always: true, toolName: part.toolName })}
            title="Approve and stop asking for this tool"
            className="rounded-md px-2.5 py-1 text-xs font-medium text-stone-600 transition hover:bg-stone-200/70"
          >
            Always allow
          </button>
          <button
            type="button"
            onClick={() => onApproval?.(part.approval!.id, true)}
            className="rounded-md bg-stone-800 px-2.5 py-1 text-xs font-medium text-stone-50 transition hover:bg-stone-700"
          >
            Allow
          </button>
        </div>
      )}

      {open && expandable && (
        <div
          className={cn(
            'mt-2 space-y-2 border-l-2 pl-3 text-xs text-stone-500',
            errorLike ? 'border-rose-200' : 'border-stone-200',
          )}
        >
          {errorLike && (
            <p className="whitespace-pre-wrap break-words text-rose-600">{errorMessage}</p>
          )}
          {out && out.urls.length > 0 && (
            <div className="space-y-1">
              <div className="font-medium text-stone-500">Sources</div>
              {out.urls.map((u) => (
                <a
                  key={u}
                  href={u}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1.5 truncate text-blue-600 hover:underline"
                  title={u}
                >
                  <Globe className="h-3 w-3 shrink-0" />
                  <span className="truncate">{u}</span>
                </a>
              ))}
            </div>
          )}
          {out && out.text && (
            <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words rounded bg-stone-100 p-2 text-stone-600">
              {out.text}
            </pre>
          )}
        </div>
      )}
    </div>
  )
}
