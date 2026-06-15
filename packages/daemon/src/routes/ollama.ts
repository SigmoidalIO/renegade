import type { FastifyInstance } from 'fastify'
import type { OllamaState } from '@renegade/types'
import type { DaemonContext } from '../context.js'
import { startSSE } from './sse.js'

const TERMINAL: OllamaState[] = ['running', 'external', 'error']

export function registerOllamaRoutes(app: FastifyInstance, ctx: DaemonContext): void {
  app.get('/api/ollama/status', async () => ctx.supervisor.getStatus())

  // Install/start Ollama, streaming status (incl. download %) as SSE.
  app.post('/api/ollama/install', (req, reply) => {
    reply.hijack()
    const sse = startSSE(reply)
    sse.send(ctx.supervisor.getStatus())

    const finishIfTerminal = (state: OllamaState) => {
      if (TERMINAL.includes(state)) {
        unsubscribe()
        sse.end()
      }
    }

    const unsubscribe = ctx.bus.subscribe((ev) => {
      if (ev.type === 'ollama-status') {
        sse.send(ev.status)
        finishIfTerminal(ev.status.state)
      }
    })

    req.raw.on('close', unsubscribe)

    ctx.supervisor
      .ensureRunning()
      .then((status) => {
        sse.send(status)
        finishIfTerminal(status.state)
      })
      .catch((err) => {
        sse.send({ state: 'error', message: String(err) })
        unsubscribe()
        sse.end()
      })
  })
}
