import type { UIMessage } from 'ai'
import type { Conversation } from '@renegade/types'
import { uuid } from './util.js'

/** Convert a vault Conversation into the UIMessage[] shape useChat seeds with,
 *  restoring image attachments as file parts (data URLs) so they re-display. */
export function toUIMessages(conv: Conversation): UIMessage[] {
  return conv.messages
    .filter((m) => m.role !== 'system')
    .map((m) => {
      const parts: UIMessage['parts'] = (m.images ?? []).map((img) => ({
        type: 'file',
        mediaType: img.mediaType,
        filename: img.filename,
        url: img.url,
      }))
      // Rebuild persisted tool calls as dynamic-tool parts (before the answer
      // text) so a reopened chat re-shows "Searched the web" + its result.
      for (const t of m.toolCalls ?? []) {
        parts.push({
          type: 'dynamic-tool',
          toolName: t.toolName,
          toolCallId: t.toolCallId ?? uuid(),
          state: t.errorText ? 'output-error' : 'output-available',
          input: t.input,
          output: t.errorText ? undefined : t.output,
          errorText: t.errorText,
        } as unknown as UIMessage['parts'][number])
      }
      if (m.content || parts.length === 0) {
        parts.push({ type: 'text', text: m.content })
      }
      return {
        id: m.id || uuid(),
        role: m.role === 'assistant' ? 'assistant' : 'user',
        parts,
      }
    })
}
