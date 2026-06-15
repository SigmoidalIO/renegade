import fs from 'node:fs/promises'
import path from 'node:path'

/** A user-added MCP integration definition (persisted; the static catalog lives
 *  in @renegade/core). Bearer tokens live in the Keychain (secret name === id),
 *  never here. OAuth tokens live in the OAuth store. */
export interface CustomIntegration {
  id: string
  name: string
  url: string
  auth: 'none' | 'bearer' | 'header' | 'oauth'
  /** Header name for bearer/header auth (default "Authorization"). */
  headerName?: string
  /** Optional OAuth scopes. */
  scopes?: string[]
  description?: string
  /** Logo brand key when added from a template (e.g. "gmail"). */
  brand?: string
  /** Data-URL favicon fetched from the server's origin (generic customs). */
  icon?: string
}

/** Persists user-defined MCP integrations to userData/custom-integrations.json. */
export class CustomIntegrationStore {
  private readonly file: string
  private cache: CustomIntegration[] | null = null

  constructor(userDataDir: string) {
    this.file = path.join(userDataDir, 'custom-integrations.json')
  }

  private async load(): Promise<CustomIntegration[]> {
    if (this.cache) return this.cache
    try {
      const raw = JSON.parse(await fs.readFile(this.file, 'utf8'))
      this.cache = Array.isArray(raw) ? (raw as CustomIntegration[]) : []
    } catch {
      this.cache = []
    }
    return this.cache
  }

  private async persist(list: CustomIntegration[]): Promise<void> {
    this.cache = list
    await fs.writeFile(this.file, JSON.stringify(list, null, 2), 'utf8')
  }

  async list(): Promise<CustomIntegration[]> {
    return [...(await this.load())]
  }

  async get(id: string): Promise<CustomIntegration | undefined> {
    return (await this.load()).find((c) => c.id === id)
  }

  /** Add (or replace by id) a custom integration. */
  async add(def: CustomIntegration): Promise<CustomIntegration> {
    const list = await this.load()
    const next = list.filter((c) => c.id !== def.id)
    next.push(def)
    await this.persist(next)
    return def
  }

  async remove(id: string): Promise<boolean> {
    const list = await this.load()
    const next = list.filter((c) => c.id !== id)
    if (next.length === list.length) return false
    await this.persist(next)
    return true
  }
}
