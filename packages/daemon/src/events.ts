import type { DaemonEvent } from '@renegade/types'

type Listener = (event: DaemonEvent) => void

/**
 * Tiny in-process pub/sub used to fan daemon events out to all connected
 * `GET /api/events` SSE clients (Ollama status changes, vault edits, etc.).
 */
export class EventBus {
  private listeners = new Set<Listener>()

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  emit(event: DaemonEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event)
      } catch {
        // a broken SSE client must not take down the emitter
      }
    }
  }
}
