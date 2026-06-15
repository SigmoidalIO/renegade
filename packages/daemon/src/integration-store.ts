import fs from 'node:fs/promises'
import path from 'node:path'

interface Entry {
  enabled: boolean
  askFirst: boolean
  /** Tool names that skip the approval prompt even when askFirst is on. */
  allowedTools: string[]
  /** Tool names discovered by connecting to the server (populated on
   *  refresh-tools). Used when the static catalog def doesn't hardcode them. */
  tools: string[]
}

const DEFAULT: Entry = { enabled: false, askFirst: true, allowedTools: [], tools: [] }

/** Persists per-integration enabled/askFirst/allowedTools to userData/integrations.json. */
export class IntegrationStore {
  private readonly file: string
  private cache: Record<string, Entry> | null = null

  constructor(userDataDir: string) {
    this.file = path.join(userDataDir, 'integrations.json')
  }

  private async load(): Promise<Record<string, Entry>> {
    if (this.cache) return this.cache
    let raw: Record<string, Partial<Entry>>
    try {
      raw = JSON.parse(await fs.readFile(this.file, 'utf8'))
    } catch {
      raw = {}
    }
    // Normalize so legacy entries (pre-allowedTools) always have the field.
    const loaded: Record<string, Entry> = {}
    for (const [id, e] of Object.entries(raw)) loaded[id] = { ...DEFAULT, ...e }
    this.cache = loaded
    return loaded
  }

  private async persist(cache: Record<string, Entry>): Promise<void> {
    await fs.writeFile(this.file, JSON.stringify(cache, null, 2), 'utf8')
  }

  async all(): Promise<Record<string, Entry>> {
    return { ...(await this.load()) }
  }

  async set(id: string, patch: Partial<Entry>): Promise<Entry> {
    const cache = await this.load()
    cache[id] = { ...(cache[id] ?? DEFAULT), ...patch }
    await this.persist(cache)
    return cache[id]
  }

  /** Add/remove a single tool from an integration's always-allow set. */
  async setToolAllowed(id: string, tool: string, allowed: boolean): Promise<Entry> {
    const cache = await this.load()
    const cur = cache[id] ?? DEFAULT
    const set = new Set(cur.allowedTools)
    if (allowed) set.add(tool)
    else set.delete(tool)
    cache[id] = { ...cur, allowedTools: [...set] }
    await this.persist(cache)
    return cache[id]
  }

  /** Record the tool names discovered by connecting to the server. */
  async setDiscoveredTools(id: string, tools: string[]): Promise<Entry> {
    const cache = await this.load()
    cache[id] = { ...(cache[id] ?? DEFAULT), tools }
    await this.persist(cache)
    return cache[id]
  }

  /** Forget an integration entirely (used when removing a custom integration). */
  async remove(id: string): Promise<void> {
    const cache = await this.load()
    if (!(id in cache)) return
    delete cache[id]
    await this.persist(cache)
  }
}
