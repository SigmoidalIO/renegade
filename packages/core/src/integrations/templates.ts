// MCP "templates" (guided aggregator shortcuts for Gmail/Slack/etc.) are
// renderer-only UX data — the daemon never uses them; they funnel into the
// normal custom-MCP flow. They live in the renderer at
// apps/desktop/src/renderer/lib/mcpTemplates.ts (the renderer can't import
// @renegade/core, whose barrel pulls in node:fs / child_process).
export {}
