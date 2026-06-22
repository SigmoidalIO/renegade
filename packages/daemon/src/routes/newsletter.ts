import type { FastifyInstance } from 'fastify'

// The renderer's CSP only allows localhost connections, so the newsletter signup
// is proxied through the daemon (Node, no CSP) to the public endpoint. Use the
// canonical www host + the `app/newsletter-signup` path directly — the apex
// 308-redirects to www, and the hyphenated path 404s.
const NEWSLETTER_URL = 'https://www.renegadeapp.ai/api/app/newsletter-signup'
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function registerNewsletterRoutes(app: FastifyInstance): void {
  app.post('/api/newsletter', async (req, reply) => {
    const email = (req.body as { email?: string }).email?.trim()
    if (!email || !EMAIL_RE.test(email)) {
      return reply.code(400).send({ error: 'A valid email is required' })
    }
    try {
      const res = await fetch(NEWSLETTER_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
        signal: AbortSignal.timeout(10_000),
      })
      if (!res.ok) return reply.code(502).send({ error: `Signup failed (HTTP ${res.status})` })
      return { ok: true }
    } catch (err) {
      return reply.code(502).send({ error: err instanceof Error ? err.message : 'Signup failed' })
    }
  })
}
