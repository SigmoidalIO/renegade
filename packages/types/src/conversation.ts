import { z } from 'zod'
import { ChatMessage } from './chat.js'

/** YAML frontmatter stored at the top of each `conversation.md`. */
export const ConversationFrontmatter = z.object({
  id: z.string(),
  title: z.string(),
  created: z.string(),
  updated: z.string(),
  /** Canonical model id form, e.g. `ollama:llama3.1:8b`. */
  model: z.string().optional(),
  provider: z.string().optional(),
  tags: z.array(z.string()).default([]),
})
export type ConversationFrontmatter = z.infer<typeof ConversationFrontmatter>

/** A full conversation loaded from the vault. */
export const Conversation = ConversationFrontmatter.extend({
  messages: z.array(ChatMessage),
  /** Absolute path of the conversation folder on disk. */
  dir: z.string().optional(),
})
export type Conversation = z.infer<typeof Conversation>

/** Lightweight item for the history sidebar (no message bodies). */
export const ConversationSummary = z.object({
  id: z.string(),
  title: z.string(),
  updated: z.string(),
  model: z.string().optional(),
  tags: z.array(z.string()).default([]),
})
export type ConversationSummary = z.infer<typeof ConversationSummary>
