/**
 * Best-effort: fetch a custom MCP server's favicon as a data URL, so the
 * renderer can show a real icon under the strict `img-src 'self' data:` CSP
 * without leaking the domain to a third-party favicon service. Returns null on
 * any failure — callers fall back to a generic icon.
 *
 * MCP servers usually live on an API subdomain with no favicon
 * (e.g. mcp.sigmoidal.io), while the registrable root domain has one
 * (sigmoidal.io), often declared via `<link rel="icon">` rather than at
 * `/favicon.ico`. So per origin (full host then root domain) we collect the
 * page's declared icons, prefer the HIGHEST-RESOLUTION one (so it isn't a
 * pixelated 16px favicon upscaled into the tile), and fall back to /favicon.ico.
 */
export async function fetchFavicon(serverUrl: string): Promise<string | null> {
  let url: URL
  try {
    url = new URL(serverUrl)
  } catch {
    return null
  }

  const origins = [url.origin]
  const labels = url.hostname.split('.')
  if (labels.length > 2) origins.push(`${url.protocol}//${labels.slice(-2).join('.')}`)

  for (const origin of origins) {
    for (const candidate of await iconCandidates(origin)) {
      if (/^data:image\//i.test(candidate)) return candidate // inline icon
      const img = await tryImage(candidate)
      if (img) return img
    }
  }
  return null
}

/** Fetch a URL and return it as an image data URL, or null if it isn't a small image. */
async function tryImage(target: string): Promise<string | null> {
  try {
    const res = await fetch(target, { signal: AbortSignal.timeout(2500), redirect: 'follow' })
    if (!res.ok) return null
    const ct = (res.headers.get('content-type') ?? '').split(';')[0]?.trim() ?? ''
    if (!/^image\//i.test(ct)) return null
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.length === 0 || buf.length > 300_000) return null
    return `data:${ct};base64,${buf.toString('base64')}`
  } catch {
    return null
  }
}

/** Candidate icon URLs for an origin, best (highest-res) first, then /favicon.ico. */
async function iconCandidates(origin: string): Promise<string[]> {
  const scored: { url: string; score: number }[] = []
  try {
    const res = await fetch(`${origin}/`, {
      signal: AbortSignal.timeout(2500),
      redirect: 'follow',
      headers: { accept: 'text/html' },
    })
    if (res.ok && /text\/html/i.test(res.headers.get('content-type') ?? '')) {
      const html = (await res.text()).slice(0, 200_000) // <head> is near the top
      for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
        if (!/rel\s*=\s*["'][^"']*icon[^"']*["']/i.test(tag)) continue
        const href = tag.match(/href\s*=\s*["']([^"']+)["']/i)?.[1]
        if (!href) continue
        let abs: string
        if (/^data:image\//i.test(href)) abs = href
        else {
          try {
            abs = new URL(href, `${origin}/`).href
          } catch {
            continue
          }
        }
        scored.push({ url: abs, score: iconScore(tag, abs) })
      }
    }
  } catch {
    /* no HTML — fall through to /favicon.ico */
  }
  scored.sort((a, b) => b.score - a.score)
  return [...scored.map((s) => s.url), `${origin}/favicon.ico`].slice(0, 6)
}

/** Rough resolution score: explicit `sizes`, else apple-touch (≈180), else small. */
function iconScore(tag: string, url: string): number {
  const dims = (tag.match(/sizes\s*=\s*["']([^"']+)["']/i)?.[1] ?? '').match(/\d+/g)?.map(Number) ?? []
  if (dims.length) return Math.max(...dims)
  if (/apple-touch-icon/i.test(tag)) return 180
  if (/\.svg(\?|$)/i.test(url)) return 256 // scalable → crisp at any size
  return 32
}
