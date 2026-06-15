import fs from 'node:fs/promises'
import path from 'node:path'
import type { OAuthRecord, OAuthRecordStore } from '@renegade/core'

/**
 * Persists per-integration OAuth state (tokens, client info, AS metadata, PKCE
 * verifier, CSRF state) to userData/oauth.json. NOTE: plaintext in userData for
 * v1 — hardening to the Keychain (like API keys) is a follow-up.
 */
export class OAuthStore {
  private readonly file: string
  private cache: Record<string, OAuthRecord> | null = null

  constructor(userDataDir: string) {
    this.file = path.join(userDataDir, 'oauth.json')
  }

  private async load(): Promise<Record<string, OAuthRecord>> {
    if (this.cache) return this.cache
    let loaded: Record<string, OAuthRecord>
    try {
      loaded = JSON.parse(await fs.readFile(this.file, 'utf8'))
    } catch {
      loaded = {}
    }
    this.cache = loaded
    return loaded
  }

  private async persist(): Promise<void> {
    await fs.writeFile(this.file, JSON.stringify(this.cache ?? {}, null, 2), 'utf8')
  }

  /** Whether usable OAuth tokens are stored for this integration. */
  async connected(id: string): Promise<boolean> {
    return Boolean((await this.load())[id]?.tokens?.access_token)
  }

  /** The current CSRF state for an in-flight flow (used to map callbacks → id). */
  async stateOf(id: string): Promise<string | undefined> {
    return (await this.load())[id]?.state
  }

  /** A per-integration store view for StoredOAuthProvider. */
  forIntegration(id: string): OAuthRecordStore {
    return {
      get: async () => (await this.load())[id] ?? {},
      set: async (rec) => {
        const c = await this.load()
        c[id] = rec
        await this.persist()
      },
      clear: async () => {
        const c = await this.load()
        delete c[id]
        await this.persist()
      },
    }
  }

  async disconnect(id: string): Promise<void> {
    const c = await this.load()
    delete c[id]
    await this.persist()
  }
}
