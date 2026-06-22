import { useEffect, useMemo, useRef, useState } from 'react'
import { useChat } from '@ai-sdk/react'
import {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithApprovalResponses,
  type FileUIPart,
} from 'ai'
import { useAppStore } from '../lib/store.js'
import { useApi, useElapsedSeconds, useSelectedCapabilities } from '../lib/hooks.js'
import { notify } from '../lib/notify.js'
import { Message } from './Message.js'
import { Composer } from './Composer.js'
import { ThinkingIndicator } from './ThinkingIndicator.js'
import { isDynamicToolPart } from './ToolCall.js'

export function ChatView() {
  const baseURL = useAppStore((s) => s.baseURL)
  const selectedModel = useAppStore((s) => s.selectedModel)
  const keepAlive = useAppStore((s) => s.keepAlive)
  const conversationId = useAppStore((s) => s.conversationId)
  // Read once on mount — ChatView is keyed by conversationId, so opening a saved
  // conversation remounts this with the right seed messages.
  const initialMessages = useAppStore.getState().pendingMessages

  const transport = useMemo(
    () => new DefaultChatTransport({ api: `${baseURL}/api/chat` }),
    [baseURL],
  )
  const { messages, sendMessage, regenerate, addToolApprovalResponse, status, stop, error } =
    useChat({
      transport,
      id: conversationId,
      messages: initialMessages ?? undefined,
      experimental_throttle: 24,
      // After the user approves/denies a tool, auto-send the follow-up so the
      // daemon resumes and actually runs (or skips) the tool — without this,
      // addToolApprovalResponse only records the decision and the UI stalls.
      sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
    })

  const api = useApi()
  const capabilities = useSelectedCapabilities()
  const canAttach = capabilities.includes('vision')
  const [errorOpen, setErrorOpen] = useState(false)

  const streaming = status === 'submitted' || status === 'streaming'
  // One continuous timer for the whole turn — shared by the post-send dots and
  // the live "Thinking" reasoning header so it doesn't reset at the handoff.
  const thinkingSeconds = useElapsedSeconds(streaming)
  const bottomRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: streaming ? 'auto' : 'smooth' })
  }, [messages, streaming])

  // Notify when a (long) generation finishes — so you can step away and get
  // pinged. Fires on the active→ready transition; notify() is no-op while the
  // window is focused, so it never fires when you're watching the reply stream.
  const prevStatus = useRef(status)
  useEffect(() => {
    const was = prevStatus.current
    prevStatus.current = status
    if ((was === 'streaming' || was === 'submitted') && status === 'ready') {
      if (useAppStore.getState().notifyOnGenerationComplete) notify('Your response is ready.')
    }
  }, [status])

  // Notify when the model asks to run a tool and is waiting on your approval.
  // Scan messages for newly-surfaced approval requests (each fires once, keyed
  // by approval id). Also focus-gated, so it only pings when you've tabbed away.
  const notifiedApprovals = useRef<Set<string>>(new Set())
  useEffect(() => {
    if (!useAppStore.getState().notifyOnInputRequest) return
    for (const m of messages) {
      for (const p of m.parts ?? []) {
        if (
          isDynamicToolPart(p) &&
          p.state === 'approval-requested' &&
          p.approval?.id &&
          !notifiedApprovals.current.has(p.approval.id)
        ) {
          notifiedApprovals.current.add(p.approval.id)
          notify(`Renegade needs your approval to run “${p.toolName}”.`)
        }
      }
    }
  }, [messages])

  const send = (text: string, files: FileUIPart[] = []) => {
    if (!selectedModel) return
    void sendMessage({ text, files }, { body: { model: selectedModel, conversationId, keepAlive } })
  }
  const onApproval = (
    id: string,
    approved: boolean,
    opts?: { always?: boolean; toolName?: string },
  ): void => {
    const toolName = opts?.toolName
    void (async () => {
      // "Always allow" → mark THIS tool as always-allowed (per-tool, so other
      // tools of the same integration still ask). Reversible in the Integrations modal.
      if (approved && opts?.always && toolName && api) {
        try {
          const integrations = await api.integrations()
          const owner = integrations.find((it) => it.toolNames.includes(toolName))
          if (owner) await api.setIntegration(owner.id, { allowTool: toolName })
        } catch {
          /* non-fatal — still approve this call below */
        }
      }
      await addToolApprovalResponse({
        id,
        approved,
        options: { body: { model: selectedModel, conversationId, keepAlive } },
      })
    })()
  }
  const noModel = !selectedModel

  const retry = () => {
    if (!selectedModel) return
    void regenerate({ body: { model: selectedModel, conversationId, keepAlive } })
  }

  const errorBanner = error ? (
    <div className="mx-auto mb-3 max-w-3xl rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0">
          An error occurred during generation.{' '}
          <button
            type="button"
            onClick={() => setErrorOpen((v) => !v)}
            className="font-medium underline underline-offset-2 hover:text-rose-900"
            aria-expanded={errorOpen}
          >
            {errorOpen ? 'Hide details' : 'Details'}
          </button>
        </span>
        <button
          type="button"
          onClick={retry}
          className="shrink-0 rounded-md bg-rose-600 px-2.5 py-1 text-xs font-medium text-white transition hover:bg-rose-700"
        >
          Retry
        </button>
      </div>
      {errorOpen ? (
        <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md bg-rose-100/70 px-2.5 py-2 font-mono text-xs text-rose-800">
          {error.message || 'No further details were provided.'}
        </pre>
      ) : null}
    </div>
  ) : null

  if (messages.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-6">
        <h2 className="mb-8 font-serif text-4xl font-medium text-stone-700">
          What&rsquo;s on your mind?
        </h2>
        <div className="w-full">
          {errorBanner}
          <Composer
            streaming={streaming}
            disabled={noModel}
            canAttach={canAttach}
            placeholder={noModel ? 'Select a model to begin…' : 'Message Renegade…'}
            onSend={send}
            onStop={stop}
          />
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-3xl flex-col gap-6 px-6 py-8">
          {messages.map((m, i) => (
            <Message
              key={m.id}
              message={m}
              onApproval={onApproval}
              active={streaming && i === messages.length - 1}
              thinkingSeconds={thinkingSeconds}
            />
          ))}
          {/* Working… indicator for the gap after sending, before the assistant
              message exists (status 'submitted'). */}
          {streaming && messages[messages.length - 1]?.role !== 'assistant' && (
            <ThinkingIndicator seconds={thinkingSeconds} />
          )}
          <div ref={bottomRef} />
        </div>
      </div>
      <div className="shrink-0 px-6 pb-4 pt-2">
        {errorBanner}
        <Composer
          streaming={streaming}
          disabled={noModel}
          canAttach={canAttach}
          onSend={send}
          onStop={stop}
        />
      </div>
    </div>
  )
}
