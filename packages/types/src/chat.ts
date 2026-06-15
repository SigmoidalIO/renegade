import { z } from 'zod'
import { ModelRef } from './provider.js'

export const ChatRole = z.enum(['system', 'user', 'assistant'])
export type ChatRole = z.infer<typeof ChatRole>

/** An image attachment on a message. `url` is a data URL in memory; on disk the
 *  bytes live in the conversation's attachments/ folder. */
export const MessageImage = z.object({
  filename: z.string(),
  mediaType: z.string(),
  url: z.string(),
})
export type MessageImage = z.infer<typeof MessageImage>

/** A tool call + its result on an assistant message, persisted so a reloaded
 *  conversation can re-show "Searched the web" (and its result). */
export const ToolInvocation = z.object({
  toolName: z.string(),
  toolCallId: z.string().optional(),
  input: z.unknown().optional(),
  output: z.unknown().optional(),
  errorText: z.string().optional(),
})
export type ToolInvocation = z.infer<typeof ToolInvocation>

/** A minimal, provider-agnostic message used over the wire and in the vault. */
export const ChatMessage = z.object({
  id: z.string(),
  role: ChatRole,
  /** Plain text / markdown content. */
  content: z.string(),
  images: z.array(MessageImage).optional(),
  /** Tool calls this (assistant) message made, with results. */
  toolCalls: z.array(ToolInvocation).optional(),
  createdAt: z.string().datetime().optional(),
})
export type ChatMessage = z.infer<typeof ChatMessage>

/** Sampling knobs we expose in the UI; forwarded to whichever provider runs. */
export const ChatParams = z.object({
  temperature: z.number().min(0).max(2).optional(),
  topP: z.number().min(0).max(1).optional(),
  maxOutputTokens: z.number().int().positive().optional(),
})
export type ChatParams = z.infer<typeof ChatParams>

/** Body of `POST /api/chat`. */
export const ChatRequest = z.object({
  /** Existing conversation to append to, or omit to start a new one. */
  conversationId: z.string().optional(),
  model: ModelRef,
  messages: z.array(ChatMessage).min(1),
  system: z.string().optional(),
  params: ChatParams.optional(),
})
export type ChatRequest = z.infer<typeof ChatRequest>
