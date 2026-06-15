import { createMCPClient } from '@ai-sdk/mcp'
import type { OAuthClientProvider } from '@ai-sdk/mcp'
import type { ToolSet } from 'ai'

/** An MCP Streamable-HTTP transport: API-key (url+headers) or OAuth (authProvider). */
export interface McpTransport {
  type: 'http'
  url: string
  headers?: Record<string, string>
  authProvider?: OAuthClientProvider
}

export interface ActiveIntegration {
  id: string
  askFirst: boolean
  /** Tool names the user "always allows" — exempt from approval even if askFirst. */
  allowedTools: string[]
  /** Prebuilt transport (caller decides API-key headers vs OAuth authProvider). */
  transport: McpTransport
}

export interface BuiltTools {
  tools: ToolSet
  /** Close all opened MCP clients (call from streamText onFinish). */
  close: () => Promise<void>
}

/**
 * Connects to enabled integrations' remote MCP servers and merges their tools
 * into one AI SDK toolset. One client per server; a failing server is skipped
 * (so one bad key doesn't break the others).
 */
export class McpManager {
  /** Connect to one server and return its tool names (then disconnect). Used to
   *  validate a server and populate the UI's tool list. Throws on failure so
   *  callers can surface a bad URL / token / unreachable host. */
  async listToolNames(transport: McpTransport): Promise<string[]> {
    const client = await createMCPClient({ transport })
    try {
      return Object.keys(await client.tools())
    } finally {
      await client.close()
    }
  }

  async buildTools(active: ActiveIntegration[]): Promise<BuiltTools> {
    const closers: Array<() => Promise<void>> = []
    let tools: ToolSet = {}

    for (const a of active) {
      try {
        const client = await createMCPClient({ transport: a.transport })
        closers.push(() => client.close())
        const serverTools = await client.tools()
        for (const [name, tool] of Object.entries(serverTools)) {
          // 'ask first' → approval before each call, EXCEPT tools the user
          // marked "always allow" (per-tool, so read vs write can differ).
          const needsApproval = a.askFirst && !a.allowedTools.includes(name)
          tools[name] = needsApproval ? { ...tool, needsApproval: true } : tool
        }
      } catch (err) {
        console.error(`[mcp] failed to connect "${a.id}":`, err instanceof Error ? err.message : err)
      }
    }

    return {
      tools,
      close: async () => {
        await Promise.allSettled(closers.map((c) => c()))
      },
    }
  }
}
