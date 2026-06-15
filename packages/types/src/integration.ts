import { z } from 'zod'

/** Per-integration on/off + consent config (persisted by the daemon). */
export const IntegrationConfig = z.object({
  enabled: z.boolean().default(false),
  /** Require user approval before each tool call from this integration. */
  askFirst: z.boolean().default(true),
  /** Tool names the user chose to "always allow" — these skip the approval
   *  prompt even when askFirst is on (per-tool, so e.g. a read tool can be
   *  trusted while a write tool still asks). */
  allowedTools: z.array(z.string()).default([]),
})
export type IntegrationConfig = z.infer<typeof IntegrationConfig>

/** What the renderer's Integrations store shows for each integration. */
export const IntegrationInfo = z.object({
  id: z.string(),
  name: z.string(),
  category: z.string(),
  tagline: z.string(),
  description: z.string(),
  /** How the user authenticates: an API key (incl. bearer token), an OAuth
   *  "Connect" flow, or none (a public / token-in-URL server). */
  auth: z.enum(['apikey', 'oauth', 'none']),
  /** Where the user gets an API key (apikey only). */
  keyUrl: z.string(),
  keyLabel: z.string(),
  toolNames: z.array(z.string()),
  enabled: z.boolean(),
  askFirst: z.boolean(),
  /** Tool names the user has marked "always allow" (skip approval). */
  allowedTools: z.array(z.string()),
  /** Whether the daemon currently holds an API key for this integration (apikey). */
  hasKey: z.boolean(),
  /** Whether OAuth tokens are stored for this integration (oauth). */
  connected: z.boolean(),
  /** True for user-added (custom) MCP servers — these can be removed. */
  custom: z.boolean().default(false),
  /** Logo brand key (e.g. "gmail") when a custom server was added from a template. */
  brand: z.string().optional(),
  /** A data-URL favicon fetched from a custom server's origin (no brand). */
  icon: z.string().optional(),
})
export type IntegrationInfo = z.infer<typeof IntegrationInfo>

/** Request body for adding a user-defined (custom) MCP integration. */
export const CustomIntegrationInput = z.object({
  /** Stable id the renderer generates (also the secret name for bearer auth). */
  id: z.string().min(1),
  name: z.string().min(1).max(60),
  /** The remote MCP server URL (http/https Streamable-HTTP). */
  url: z.string().url(),
  /** none = public/token-in-URL; bearer = Authorization: Bearer; header = a raw
   *  custom header (e.g. x-api-key); oauth = Connect flow. */
  auth: z.enum(['none', 'bearer', 'header', 'oauth']),
  /** Header name for bearer/header auth (default "Authorization"). */
  headerName: z.string().optional(),
  /** Optional OAuth scopes. */
  scopes: z.array(z.string()).optional(),
  description: z.string().max(280).optional(),
  /** Logo brand key when added from a template (e.g. "gmail"). */
  brand: z.string().optional(),
})
export type CustomIntegrationInput = z.infer<typeof CustomIntegrationInput>
