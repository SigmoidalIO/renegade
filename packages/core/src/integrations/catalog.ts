/** A Streamable-HTTP MCP transport config (matches @ai-sdk/mcp's shape). */
export interface McpHttpTransport {
  type: 'http'
  url: string
  headers?: Record<string, string>
}

interface BaseDef {
  id: string
  name: string
  /** Store category, e.g. "Web Search". */
  category: string
  /** Short one-line tagline for the store card. */
  tagline: string
  description: string
  /** Tool names this server exposes (for display + tool→integration mapping).
   *  May be empty for OAuth servers whose tools are only known after connecting. */
  toolNames: string[]
}

/** An integration the user authenticates with an API key. */
export interface ApiKeyIntegration extends BaseDef {
  auth: 'apikey'
  /** Key in the secrets map (the API key the user provides). */
  secretName: string
  /** Where to get an API key. */
  keyUrl: string
  keyLabel: string
  /** Build the remote MCP transport from the user's API key. */
  transport: (apiKey: string) => McpHttpTransport
}

/** An integration the user authenticates with an OAuth "Connect" flow. */
export interface OAuthIntegration extends BaseDef {
  auth: 'oauth'
  /** The remote MCP server URL (its auth server is discovered from this). */
  mcpUrl: string
  /** Optional requested scopes. */
  scopes?: string[]
}

export type IntegrationDef = ApiKeyIntegration | OAuthIntegration

/**
 * Curated MCP integrations. Both connect to the vendor's hosted (remote)
 * Streamable-HTTP MCP server — no local process. Endpoints/auth verified
 * 2026-06: Exa via ?exaApiKey= query param; Tavily via Authorization: Bearer
 * (the /mcp/ trailing slash matters).
 */
export const INTEGRATIONS: IntegrationDef[] = [
  {
    id: 'exa',
    auth: 'apikey',
    name: 'Exa',
    category: 'Web Search',
    tagline: 'Neural web search built for AI',
    description:
      'Exa gives your AI fast, relevant web search and full page content — great for up-to-date answers and research.',
    secretName: 'exa',
    keyUrl: 'https://dashboard.exa.ai/api-keys',
    keyLabel: 'Exa API key',
    toolNames: ['web_search_exa', 'web_fetch_exa'],
    transport: (apiKey) => ({
      type: 'http',
      url: `https://mcp.exa.ai/mcp?exaApiKey=${encodeURIComponent(apiKey)}`,
    }),
  },
  {
    id: 'tavily',
    auth: 'apikey',
    name: 'Tavily',
    category: 'Web Search',
    tagline: 'Search, extract & crawl for agents',
    description:
      'Tavily is a search API built for AI agents — search the web, extract page content, and crawl sites.',
    secretName: 'tavily',
    keyUrl: 'https://app.tavily.com',
    keyLabel: 'Tavily API key',
    toolNames: ['tavily_search', 'tavily_extract', 'tavily_crawl', 'tavily_map'],
    transport: (apiKey) => ({
      type: 'http',
      url: 'https://mcp.tavily.com/mcp/',
      headers: { Authorization: `Bearer ${apiKey}` },
    }),
  },
  // ── Popular first-party hosted MCP servers (verified 2026-06) ──────────────
  // OAuth entries require the server to support Dynamic Client Registration
  // (RFC 7591), which StoredOAuthProvider relies on — Notion/Linear/Sentry/
  // Atlassian document DCR. GitHub & Hugging Face authenticate with a token
  // (Bearer header), sidestepping OAuth entirely. Gmail/Slack are intentionally
  // absent: they have no shareable first-party endpoint (per-user aggregator
  // URLs only) — add those via "Add custom MCP".
  {
    id: 'github',
    auth: 'apikey',
    name: 'GitHub',
    category: 'Developer',
    tagline: 'Repos, issues, PRs & Actions',
    description:
      'GitHub’s hosted MCP server — search code, manage issues and pull requests, inspect Actions runs, and more. Authenticate with a personal access token.',
    secretName: 'github',
    keyUrl: 'https://github.com/settings/personal-access-tokens',
    keyLabel: 'GitHub token (PAT)',
    toolNames: [],
    transport: (apiKey) => ({
      type: 'http',
      url: 'https://api.githubcopilot.com/mcp/',
      headers: { Authorization: `Bearer ${apiKey}` },
    }),
  },
  {
    id: 'huggingface',
    auth: 'apikey',
    name: 'Hugging Face',
    category: 'Developer',
    tagline: 'Search models, datasets & Spaces',
    description:
      'The Hugging Face Hub MCP server — semantic search across models, datasets, Spaces and papers. Authenticate with a Hugging Face access token.',
    secretName: 'huggingface',
    keyUrl: 'https://huggingface.co/settings/tokens',
    keyLabel: 'Hugging Face token',
    toolNames: [],
    transport: (apiKey) => ({
      type: 'http',
      url: 'https://huggingface.co/mcp',
      headers: { Authorization: `Bearer ${apiKey}` },
    }),
  },
  {
    id: 'notion',
    auth: 'oauth',
    name: 'Notion',
    category: 'Productivity',
    tagline: 'Notes, docs, wikis & databases',
    description:
      'Notion’s hosted MCP server — search your workspace, read and create pages, and query databases. Connect with one click (OAuth).',
    mcpUrl: 'https://mcp.notion.com/mcp',
    toolNames: [],
  },
  {
    id: 'linear',
    auth: 'oauth',
    name: 'Linear',
    category: 'Productivity',
    tagline: 'Issues, projects & cycles',
    description:
      'Linear’s hosted MCP server — find, create and update issues, projects and comments. Connect with one click (OAuth).',
    mcpUrl: 'https://mcp.linear.app/mcp',
    toolNames: [],
  },
  {
    id: 'sentry',
    auth: 'oauth',
    name: 'Sentry',
    category: 'Developer',
    tagline: 'Errors, issues & root-cause analysis',
    description:
      'Sentry’s hosted MCP server — inspect errors and issues across your projects, plus Seer AI root-cause analysis. Connect with one click (OAuth).',
    mcpUrl: 'https://mcp.sentry.dev/mcp',
    toolNames: [],
  },
  {
    id: 'atlassian',
    auth: 'oauth',
    name: 'Atlassian',
    category: 'Productivity',
    tagline: 'Jira & Confluence (Atlassian Cloud)',
    description:
      'Atlassian’s hosted Rovo MCP server — work with Jira issues and Confluence pages in your Atlassian Cloud site. Connect with one click (OAuth).',
    mcpUrl: 'https://mcp.atlassian.com/v1/mcp',
    toolNames: [],
  },
  {
    id: 'pipedream',
    auth: 'oauth',
    name: 'Pipedream',
    category: 'Automation',
    tagline: 'Gmail, Slack & 2,000+ apps',
    description:
      'One login for Gmail, Slack, Google Calendar, GitHub and 2,000+ apps. Click Connect, then on Pipedream’s page choose which apps to enable — their tools then appear here. If they don’t show up right away, hit “Refresh tools”. Manage enabled apps anytime at pipedream.com.',
    // Fixed end-user endpoint (verified): mcp.pipedream.net/v2 is OAuth-protected
    // and the auth server (mcp.pipedream.com) supports Dynamic Client Registration,
    // so StoredOAuthProvider connects with no API key / URL paste.
    mcpUrl: 'https://mcp.pipedream.net/v2',
    toolNames: [],
  },
]
