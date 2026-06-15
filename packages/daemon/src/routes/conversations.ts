import type { FastifyInstance } from 'fastify'
import type { DaemonContext } from '../context.js'

export function registerConversationRoutes(app: FastifyInstance, ctx: DaemonContext): void {
  app.get('/api/conversations', async () => ctx.vault.list())

  app.get('/api/conversations/:id', async (req, reply) => {
    const { id } = req.params as { id: string }
    const conv = await ctx.vault.load(id)
    if (!conv) return reply.code(404).send({ error: 'not found' })
    return conv
  })

  app.delete('/api/conversations/:id', async (req) => {
    const { id } = req.params as { id: string }
    await ctx.vault.delete(id)
    ctx.bus.emit({ type: 'vault-changed', conversationId: id })
    return { ok: true }
  })
}
