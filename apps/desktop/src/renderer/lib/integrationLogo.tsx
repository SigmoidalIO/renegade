import { Server } from 'lucide-react'
import {
  siGithub,
  siNotion,
  siLinear,
  siSentry,
  siAtlassian,
  siHuggingface,
  siGmail,
  siGooglecalendar,
  siGoogledrive,
} from 'simple-icons'
import exaLogo from '../assets/integrations/exa.png'
import tavilyLogo from '../assets/integrations/tavily.png'

/** Vendored raster logos (not in simple-icons). */
const IMG_LOGOS: Record<string, string> = {
  exa: exaLogo,
  tavily: tavilyLogo,
}

/** Brand marks from simple-icons (path + hex), keyed by integration id. */
const BRAND: Record<string, { path: string; hex: string }> = {
  github: siGithub,
  notion: siNotion,
  linear: siLinear,
  sentry: siSentry,
  atlassian: siAtlassian,
  huggingface: siHuggingface,
  gmail: siGmail,
  googlecalendar: siGooglecalendar,
  googledrive: siGoogledrive,
  // (Pipedream/Composio aren't in simple-icons → monogram fallback.)
  // Slack intentionally absent: simple-icons removed its mark at Slack's request.
}

/** Stable hue from an id so each monogram has a consistent color. */
function hueFromId(id: string): number {
  let h = 0
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return h % 360
}

/** An integration's logo: a brand mark when known, a vendored image for
 *  Exa/Tavily, a server icon for custom servers, else a colored monogram. */
export function IntegrationLogo({
  id,
  name,
  brand,
  icon,
  size = 32,
}: {
  id: string
  name?: string
  /** Brand key for custom servers added from a template (e.g. "gmail"). */
  brand?: string
  /** A data-URL favicon (generic custom servers). */
  icon?: string
  size?: number
}) {
  const tile = 'inline-flex shrink-0 items-center justify-center rounded-lg border border-stone-200/70 bg-white'

  const img = IMG_LOGOS[id]
  if (img) {
    return (
      <img
        src={img}
        alt=""
        className={`${tile} object-contain p-1`}
        style={{ width: size, height: size }}
      />
    )
  }

  // A brand mark (template-tagged custom, or a static catalog id like "github").
  const mark = (brand && BRAND[brand]) || BRAND[id]
  if (mark) {
    return (
      <span className={tile} style={{ width: size, height: size }}>
        <svg
          role="img"
          viewBox="0 0 24 24"
          width={size * 0.58}
          height={size * 0.58}
          fill={`#${mark.hex}`}
        >
          <path d={mark.path} />
        </svg>
      </span>
    )
  }

  // A fetched favicon (generic custom server).
  if (icon) {
    return (
      <img
        src={icon}
        alt=""
        className={`${tile} object-contain p-1`}
        style={{ width: size, height: size }}
      />
    )
  }

  // A custom server with no known brand/icon → generic server icon.
  if (id.startsWith('custom-') && !brand) {
    return (
      <span
        className="inline-flex shrink-0 items-center justify-center rounded-lg bg-stone-100 text-stone-400"
        style={{ width: size, height: size }}
      >
        <Server style={{ width: size * 0.5, height: size * 0.5 }} />
      </span>
    )
  }

  // Monogram, seeded by brand (so e.g. Slack is always the same color).
  const seed = brand || id
  const letter = (name?.trim()[0] ?? brand?.[0] ?? id[0] ?? '?').toUpperCase()
  const hue = hueFromId(seed)
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-lg font-semibold"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.42,
        background: `hsl(${hue} 60% 92%)`,
        color: `hsl(${hue} 55% 36%)`,
      }}
    >
      {letter}
    </span>
  )
}
