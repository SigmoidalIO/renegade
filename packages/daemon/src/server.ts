import Fastify, { type FastifyInstance } from 'fastify'
import cors from '@fastify/cors'
import { buildHealth } from '@renegade/core'
import type { DaemonContext } from './context.js'
import { registerChatRoutes } from './routes/chat.js'
import { registerOllamaRoutes } from './routes/ollama.js'
import { registerModelRoutes } from './routes/models.js'
import { registerConversationRoutes } from './routes/conversations.js'
import { registerIntegrationRoutes } from './routes/integrations.js'
import { registerNewsletterRoutes } from './routes/newsletter.js'

/**
 * Build the Fastify app. The daemon binds 127.0.0.1 only, so reflecting any
 * origin is safe (it is never network-reachable) and lets both the Vite dev
 * server origin and the packaged `file://`/`app://` origin talk to it.
 */
export async function buildServer(ctx: DaemonContext): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: process.env.RENEGADE_LOG_LEVEL ?? 'info',
      transport: undefined,
    },
  })

  await app.register(cors, { origin: true })

  app.get('/health', async () => buildHealth(ctx.version, ctx.startedAt))

  registerChatRoutes(app, ctx)
  registerOllamaRoutes(app, ctx)
  registerModelRoutes(app, ctx)
  registerConversationRoutes(app, ctx)
  registerIntegrationRoutes(app, ctx)
  registerNewsletterRoutes(app)

  // Server-Sent Events stream of DaemonEvents.
  app.get('/api/events', (req, reply) => {
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      'Access-Control-Allow-Origin': '*', // hijacked write bypasses @fastify/cors
    })

    const write = (data: unknown) => {
      reply.raw.write(`data: ${JSON.stringify(data)}\n\n`)
    }

    write({ type: 'hello', version: ctx.version })
    const unsubscribe = ctx.bus.subscribe(write)
    const ping = setInterval(() => reply.raw.write(': ping\n\n'), 15_000)

    req.raw.on('close', () => {
      clearInterval(ping)
      unsubscribe()
    })
  })

  return app
}
