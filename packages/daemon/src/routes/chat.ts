import type { FastifyInstance } from 'fastify'
import {
  convertToModelMessages,
  generateText,
  isFileUIPart,
  smoothStream,
  stepCountIs,
  streamText,
  type ToolSet,
  type UIMessage,
} from 'ai'
import { StoredOAuthProvider, resolveModel, type ActiveIntegration } from '@renegade/core'
import { listRuntime } from '../integration-runtime.js'
import {
  ChatMessage,
  type MessageImage,
  ModelRef,
  type ToolInvocation,
  formatModelId,
} from '@renegade/types'
import type { DaemonContext } from '../context.js'

function extFromMime(mime: string): string {
  if (mime.includes('png')) return 'png'
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg'
  if (mime.includes('webp')) return 'webp'
  if (mime.includes('gif')) return 'gif'
  return 'img'
}

/** Extract image attachments from a UI message into persistable MessageImages. */
function uiImages(m: UIMessage, msgIndex: number): MessageImage[] {
  return (m.parts ?? [])
    .filter(isFileUIPart)
    .filter((p) => p.mediaType.startsWith('image/') && !!p.url)
    .map((p, j) => ({
      filename: `${msgIndex}-${j}.${extFromMime(p.mediaType)}`,
      mediaType: p.mediaType,
      url: p.url,
    }))
}

interface ChatBody {
  messages: UIMessage[]
  model: unknown
  system?: string
  conversationId?: string
  /** Ollama keep_alive override from the user's setting (duration string / -1). */
  keepAlive?: string | number
}

/** Concatenate the text parts of a UI message into plain markdown. */
function uiText(m: UIMessage): string {
  return (m.parts ?? [])
    .filter((p): p is { type: 'text'; text: string } => p.type === 'text')
    .map((p) => p.text)
    .join('')
}

/** Pull a prior assistant message's tool calls (from the client history) so
 *  they survive a re-save of the conversation. */
function uiToolCalls(m: UIMessage): ToolInvocation[] {
  return (m.parts ?? [])
    .filter((p) => (p as { type?: string }).type === 'dynamic-tool')
    .map((p) => {
      const t = p as {
        toolName: string
        toolCallId?: string
        input?: unknown
        output?: unknown
        errorText?: string
      }
      return {
        toolName: t.toolName,
        toolCallId: t.toolCallId,
        input: t.input,
        output: t.output,
        errorText: t.errorText,
      }
    })
}

function deriveTitle(messages: ChatMessage[]): string {
  const firstUser = messages.find((m) => m.role === 'user')
  const text = firstUser?.content.trim().replace(/\s+/g, ' ') ?? 'New chat'
  return text.length > 60 ? `${text.slice(0, 57)}…` : text
}

export function registerChatRoutes(app: FastifyInstance, ctx: DaemonContext): void {
  app.post('/api/chat', async (req, reply) => {
    const body = req.body as ChatBody
    const model = ModelRef.parse(body.model)
    const uiMessages = body.messages ?? []

    let canThink = false
    if (model.provider === 'ollama') {
      await ctx.supervisor.ensureRunning()
      // Enable `think` ONLY for thinking-capable models — ai-sdk-ollama surfaces
      // Ollama's `thinking` field as reasoning parts only when think:true, but
      // think:true ERRORS ("does not support thinking") on models that don't
      // declare the capability (gemma3, llama3.2, Sigmo's template).
      canThink = (await ctx.ollama.capabilities(model.model)).includes('thinking')
    }
    const languageModel = resolveModel(model, {
      ollamaBaseURL: ctx.supervisor.getBaseURL(),
      think: canThink ? true : undefined,
      keepAlive: body.keepAlive,
    })

    // Gather MCP tools from enabled integrations — but only if the model can
    // actually call tools (e.g. gemma3 cannot), else skip to avoid errors.
    const { tools, closeTools } = await gatherTools(ctx, model)

    // Cancellation: abort the upstream model call when the client disconnects.
    const ac = new AbortController()
    req.raw.on('close', () => ac.abort())

    const modelMessages = await convertToModelMessages(uiMessages)
    const result = streamText({
      model: languageModel,
      system: body.system,
      messages: modelMessages,
      tools,
      // Multi-step: auto-run tool calls and continue, capped to keep it bounded.
      stopWhen: tools ? stepCountIs(6) : undefined,
      abortSignal: ac.signal,
      experimental_transform: smoothStream({ delayInMs: 14, chunking: 'word' }),
      onFinish: async ({ text, dynamicToolCalls, dynamicToolResults }) => {
        // Capture this turn's MCP tool calls + results so the conversation can
        // re-show them after a reload (matched by toolCallId).
        const invocations: ToolInvocation[] = dynamicToolCalls.map((tc) => {
          const res = dynamicToolResults.find((r) => r.toolCallId === tc.toolCallId)
          return {
            toolName: tc.toolName,
            toolCallId: tc.toolCallId,
            input: tc.input,
            output: res?.output,
          }
        })
        try {
          await persist(ctx, body, uiMessages, text, model, invocations)
        } catch (err) {
          app.log.error({ err }, 'failed to persist conversation')
        } finally {
          await closeTools()
        }
      },
    })

    reply.hijack()
    // consumeStream ensures onFinish (which closes MCP clients) fires even if
    // the client disconnects mid-stream.
    result.consumeStream()
    // hijack() bypasses @fastify/cors — set the CORS header on the stream
    // ourselves or the browser blocks it ("Failed to fetch").
    result.pipeUIMessageStreamToResponse(reply.raw, {
      headers: { 'Access-Control-Allow-Origin': '*' },
      // The AI SDK masks stream errors to "An error occurred." by default. This
      // is a local, single-user daemon, so forward the real message — the UI's
      // "Details" expander shows it verbatim.
      onError: (err) =>
        err instanceof Error ? err.message : typeof err === 'string' ? err : 'Unknown error',
    })
  })
}

/** Build MCP tools for the enabled integrations, gated on tool capability. */
async function gatherTools(
  ctx: DaemonContext,
  model: ModelRef,
): Promise<{ tools: ToolSet | undefined; closeTools: () => Promise<void> }> {
  const noop = async () => undefined
  // Only Ollama models gate on capability today; check for 'tools'.
  if (model.provider === 'ollama') {
    const caps = await ctx.ollama.capabilities(model.model)
    if (!caps.includes('tools')) return { tools: undefined, closeTools: noop }
  }
  const cfg = await ctx.integrations.all()
  const runtime = await listRuntime(ctx)
  const active: ActiveIntegration[] = []
  for (const r of runtime) {
    const c = cfg[r.id]
    if (!c?.enabled) continue
    const common = { id: r.id, askFirst: c.askFirst ?? true, allowedTools: c.allowedTools ?? [] }
    if (r.auth === 'oauth') {
      if (!r.mcpUrl || !(await ctx.oauth.connected(r.id))) continue
      const provider = new StoredOAuthProvider(
        ctx.oauth.forIntegration(r.id),
        `${ctx.selfBaseUrl ?? 'http://127.0.0.1'}/api/oauth/callback`,
        { clientName: 'Renegade', scope: r.scopes?.join(' ') },
      )
      active.push({ ...common, transport: { type: 'http', url: r.mcpUrl, authProvider: provider } })
    } else {
      // apikey / bearer / none — the runtime knows how to build the transport.
      const transport = r.buildTransport?.(ctx.secrets)
      if (!transport) continue
      active.push({ ...common, transport })
    }
  }
  if (active.length === 0) return { tools: undefined, closeTools: noop }

  const built = await ctx.mcp.buildTools(active)
  const hasTools = Object.keys(built.tools).length > 0
  return { tools: hasTools ? built.tools : undefined, closeTools: hasTools ? built.close : noop }
}

async function persist(
  ctx: DaemonContext,
  body: ChatBody,
  uiMessages: UIMessage[],
  assistantText: string,
  model: ModelRef,
  toolCalls: ToolInvocation[] = [],
): Promise<void> {
  const now = new Date().toISOString()
  const messages: ChatMessage[] = uiMessages.map((m, i) => {
    const images = uiImages(m, i)
    const tools = m.role === 'assistant' ? uiToolCalls(m) : []
    return {
      id: `${body.conversationId ?? 'msg'}-${i}`,
      role: m.role === 'system' ? 'system' : m.role === 'assistant' ? 'assistant' : 'user',
      content: uiText(m),
      images: images.length ? images : undefined,
      toolCalls: tools.length ? tools : undefined,
    }
  })
  messages.push({
    id: 'assistant',
    role: 'assistant',
    content: assistantText,
    toolCalls: toolCalls.length ? toolCalls : undefined,
    createdAt: now,
  })

  const modelId = formatModelId(model)
  let conv = body.conversationId ? await ctx.vault.load(body.conversationId) : null
  const isNew = !conv
  if (!conv) {
    conv = ctx.vault.newConversation(deriveTitle(messages), modelId, model.provider, body.conversationId)
  }
  conv.messages = messages
  conv.model = modelId
  conv.provider = model.provider
  await ctx.vault.save(conv)
  ctx.bus.emit({ type: 'vault-changed', conversationId: conv.id })

  // On the first turn, generate a proper title (like ChatGPT/Claude) in the
  // background, then update + re-emit so the sidebar refines the title.
  if (isNew) {
    const convId = conv.id
    const firstUser = messages.find((m) => m.role === 'user')?.content ?? ''
    void generateTitle(ctx, model, firstUser, assistantText, body.keepAlive)
      .then(async (title) => {
        if (!title) return
        const fresh = await ctx.vault.load(convId)
        if (!fresh) return
        fresh.title = title
        await ctx.vault.save(fresh)
        ctx.bus.emit({ type: 'vault-changed', conversationId: convId })
      })
      .catch(() => undefined)
  }
}

function cleanTitle(text: string): string {
  // Belt-and-suspenders: drop any <think>…</think> block in case a model emits
  // reasoning inline despite think:false.
  let s = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
  s = (s.split('\n').find((l) => l.trim()) ?? '').trim()
  s = s.replace(/^["'`*#\s]+|["'`*\s]+$/g, '').replace(/[.]+$/, '').trim()
  return s.length > 60 ? `${s.slice(0, 57)}…` : s
}

/** Ask the chat model for a short title summarizing the first exchange. */
async function generateTitle(
  ctx: DaemonContext,
  model: ModelRef,
  firstUser: string,
  assistantText: string,
  keepAlive?: string | number,
): Promise<string> {
  if (!firstUser.trim()) return ''
  try {
    if (model.provider === 'ollama') await ctx.supervisor.ensureRunning()
    // think:false — a reasoning model (Sigmo/qwen3) would otherwise spend the
    // whole output-token budget on a <think> block and emit no title, so the
    // sidebar falls back to the first message. Disabling it makes titles fast
    // (~a dozen tokens) and reliable.
    const lm = resolveModel(model, {
      ollamaBaseURL: ctx.supervisor.getBaseURL(),
      think: false,
      keepAlive,
    })
    const { text } = await generateText({
      model: lm,
      system:
        'You generate a short, specific title for a chat conversation. Reply with ONLY the title: 3–6 words, no quotes, no trailing punctuation, no preamble or explanation.',
      prompt: `Conversation:\nUser: ${firstUser.slice(0, 600)}\nAssistant: ${assistantText.slice(0, 600)}\n\nTitle:`,
      maxOutputTokens: 256,
      abortSignal: AbortSignal.timeout(25_000),
    })
    return cleanTitle(text)
  } catch {
    return ''
  }
}
