import type { FastifyInstance } from 'fastify'
import { CURATED_CATALOG } from '@renegade/core'
import type { DaemonContext } from '../context.js'
import { startSSE } from './sse.js'

export function registerModelRoutes(app: FastifyInstance, ctx: DaemonContext): void {
  app.get('/api/models/catalog', async () => CURATED_CATALOG)

  app.get('/api/models/local', async () => {
    try {
      return await ctx.ollama.listLocal()
    } catch {
      return [] // Ollama not running yet
    }
  })

  app.get('/api/models/loaded', async () => {
    try {
      return await ctx.ollama.listLoaded()
    } catch {
      return []
    }
  })

  // Capabilities (vision/tools/thinking/…) of a specific model, for gating UI.
  app.get('/api/models/capabilities', async (req) => {
    const name = (req.query as { name?: string }).name
    if (!name) return { capabilities: [] as string[] }
    try {
      return { capabilities: await ctx.ollama.capabilities(name) }
    } catch {
      return { capabilities: [] as string[] }
    }
  })

  // Pull a model (library name or `hf.co/...`), streaming progress as SSE.
  app.post('/api/models/pull', async (req, reply) => {
    const body = req.body as { model?: string }
    const model = body.model?.trim()
    if (!model) {
      return reply.code(400).send({ error: 'model is required' })
    }

    // Open the SSE stream FIRST, then ensure the engine is up. ensureRunning()
    // may download + start Ollama on a fresh machine (minutes); doing it before
    // hijack() would block the client's fetch with zero feedback. The engine's
    // own download% streams separately over /api/events.
    reply.hijack()
    const sse = startSSE(reply)
    // Cancel the pull only on a REAL client disconnect. Listen on the response
    // socket (reply.raw) — NOT req.raw, whose 'close' fires the instant the POST
    // body is consumed (~+0ms), which would abort every pull immediately.
    const ac = new AbortController()
    reply.raw.on('close', () => {
      ac.abort()
      sse.end()
    })
    try {
      sse.send({ status: 'preparing the local engine…' })
      const engine = await ctx.supervisor.ensureRunning()
      if (engine.state === 'error') {
        // ensureRunning swallows its own failure into an 'error' status — forward
        // it so the client shows a reason instead of a stalled bar.
        sse.send({
          status: 'error',
          done: true,
          error: engine.message || 'Could not start the local engine.',
        })
        return reply
      }
      for await (const progress of ctx.ollama.pull(model, ac.signal)) {
        if (sse.closed) break
        sse.send(progress)
      }
      if (!ac.signal.aborted) {
        // Capabilities (thinking/tools/vision) are only fully known now that the
        // template is present — drop any stale mid-download reading.
        ctx.ollama.invalidateCapabilities(model)
        sse.send({ status: 'success', done: true, percent: 100 })
      }
    } catch (err) {
      if (!ac.signal.aborted) sse.send({ status: 'error', done: true, error: String(err) })
    } finally {
      sse.end()
    }
    return reply
  })

  app.delete('/api/models/:name', async (req) => {
    const { name } = req.params as { name: string }
    const model = decodeURIComponent(name)
    await ctx.ollama.delete(model)
    ctx.ollama.invalidateCapabilities(model)
    return { ok: true }
  })

  // Warm a model into memory (no generation) so the first chat message doesn't
  // pay the multi-second cold load. Called by the renderer when the user picks
  // a local model. Best-effort: returns ok:false rather than erroring if the
  // model isn't available yet.
  app.post('/api/models/preload', async (req, reply) => {
    const body = req.body as { model?: string; keepAlive?: string | number }
    const model = body.model?.trim()
    if (!model) return reply.code(400).send({ error: 'model is required' })
    try {
      await ctx.supervisor.ensureRunning()
      await ctx.ollama.load(model, body.keepAlive)
      return { ok: true }
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })
}
