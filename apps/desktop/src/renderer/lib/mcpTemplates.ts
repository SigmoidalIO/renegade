// Removed. Aggregator "templates" (guided per-service custom adds) are gone:
// Composio was dropped (too much setup) and Pipedream can't be scoped per-app
// from a client, so it's a single OAuth catalog connector instead
// (core/integrations/catalog.ts). Gmail/Slack/etc. go through that Pipedream tile.
// Kept as an empty module so the file isn't dangling; safe to delete.
export {}
