import type { FastifyReply } from 'fastify'

export interface SSEChannel {
  send(data: unknown): void
  end(): void
  readonly closed: boolean
}

/** Begin a Server-Sent Events response on a hijacked Fastify reply.
 *
 * `reply.hijack()` bypasses @fastify/cors's hook, so we MUST set the CORS
 * header here or the browser blocks the (otherwise working) stream. The daemon
 * is loopback-only with no credentials, so `*` is safe and matches any origin
 * (including the packaged app's `null`/`file://` origin). */
export function startSSE(reply: FastifyReply): SSEChannel {
  reply.raw.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
    'Access-Control-Allow-Origin': '*',
  })
  let closed = false
  return {
    send(data: unknown) {
      if (!closed) reply.raw.write(`data: ${JSON.stringify(data)}\n\n`)
    },
    end() {
      if (!closed) {
        closed = true
        reply.raw.end()
      }
    },
    get closed() {
      return closed
    },
  }
}
