import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import matter from 'gray-matter'
import type {
  ChatMessage,
  ChatRole,
  Conversation,
  ConversationFrontmatter,
  ConversationSummary,
  MessageImage,
  ToolInvocation,
} from '@renegade/types'

const MSG_MARKER =
  /<!-- renegade:msg role="(user|assistant|system)"(?: at="([^"]*)")? -->/g
const IMG_REF = /!\[[^\]]*\]\(attachments\/([^)\s]+)\)/g
// Tool calls round-trip as base64'd JSON inside an HTML comment: invisible in
// Obsidian, and base64 can't collide with the comment's `-->` terminator.
const TOOLS_MARKER = /<!-- renegade:tools ([A-Za-z0-9+/=]+) -->/

function mimeFromExt(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase()
  if (ext === 'png') return 'image/png'
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg'
  if (ext === 'webp') return 'image/webp'
  if (ext === 'gif') return 'image/gif'
  return 'application/octet-stream'
}

function dataUrlToBuffer(dataUrl: string): Buffer | null {
  const m = dataUrl.match(/^data:[^;]+;base64,(.*)$/s)
  return m ? Buffer.from(m[1]!, 'base64') : null
}

function slugify(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'chat'
  )
}

function serializeBody(messages: ChatMessage[]): string {
  // HTML-comment markers give a deterministic re-parse boundary (invisible in
  // Obsidian) while the `## Role · ts` heading keeps the file human-readable.
  return messages
    .map((m) => {
      const heading = `## ${m.role.charAt(0).toUpperCase()}${m.role.slice(1)}${
        m.createdAt ? ` · ${m.createdAt}` : ''
      }`
      const marker = `<!-- renegade:msg role="${m.role}"${m.createdAt ? ` at="${m.createdAt}"` : ''} -->`
      // Images embed as relative links (legible in Obsidian); bytes live in attachments/.
      const imageMd = (m.images ?? [])
        .map((img) => `![${img.filename}](attachments/${img.filename})`)
        .join('\n')
      const inner = [imageMd, m.content.trim()].filter(Boolean).join('\n\n')
      const toolsComment = m.toolCalls?.length
        ? `<!-- renegade:tools ${Buffer.from(JSON.stringify(m.toolCalls), 'utf8').toString('base64')} -->\n`
        : ''
      return `${marker}\n${heading}\n\n${inner}\n${toolsComment}`
    })
    .join('\n')
}

function parseBody(body: string, conversationId: string): ChatMessage[] {
  const matches = [...body.matchAll(MSG_MARKER)]
  const out: ChatMessage[] = []
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i]!
    const role = m[1] as ChatRole
    const createdAt = m[2] || undefined
    const start = (m.index ?? 0) + m[0].length
    const end = i + 1 < matches.length ? (matches[i + 1]!.index ?? body.length) : body.length
    let raw = body.slice(start, end).replace(/^\s*## [^\n]*\n+/, '') // strip heading line
    // Decode + strip the tool-calls comment before parsing prose/images.
    let toolCalls: ToolInvocation[] | undefined
    const tm = raw.match(TOOLS_MARKER)
    if (tm) {
      try {
        toolCalls = JSON.parse(Buffer.from(tm[1]!, 'base64').toString('utf8')) as ToolInvocation[]
      } catch {
        // corrupt block — ignore
      }
      raw = raw.replace(TOOLS_MARKER, '')
    }
    const images: MessageImage[] = []
    for (const ref of raw.matchAll(IMG_REF)) {
      const filename = ref[1]!
      images.push({ filename, mediaType: mimeFromExt(filename), url: `attachments/${filename}` })
    }
    const content = raw.replace(IMG_REF, '').trim()
    out.push({
      id: `${conversationId}-${i}`,
      role,
      content,
      createdAt,
      images: images.length ? images : undefined,
      toolCalls: toolCalls?.length ? toolCalls : undefined,
    })
  }
  return out
}

/** Reads and writes conversations as Markdown files in an Obsidian-style vault. */
export class VaultStore {
  private indexById = new Map<string, string>() // conversationId -> folder path

  constructor(private readonly vaultDir: string) {}

  private get conversationsDir(): string {
    return path.join(this.vaultDir, 'conversations')
  }

  /** Allocate a new conversation (id + on-disk folder), without writing yet. */
  newConversation(
    title: string,
    model?: string,
    provider?: string,
    id: string = randomUUID(),
  ): Conversation {
    const now = new Date().toISOString()
    const date = now.slice(0, 10)
    const year = now.slice(0, 4)
    const dir = path.join(this.conversationsDir, year, `${date}-${slugify(title)}-${id.slice(0, 8)}`)
    this.indexById.set(id, dir)
    return { id, title, created: now, updated: now, model, provider, tags: [], messages: [], dir }
  }

  async save(conv: Conversation): Promise<void> {
    const dir = conv.dir ?? this.indexById.get(conv.id)
    if (!dir) throw new Error(`No folder known for conversation ${conv.id}`)
    await fs.mkdir(dir, { recursive: true })
    const frontmatter: ConversationFrontmatter = {
      id: conv.id,
      title: conv.title,
      created: conv.created,
      updated: new Date().toISOString(),
      model: conv.model,
      provider: conv.provider,
      tags: conv.tags ?? [],
    }
    await this.writeImages(dir, conv.messages)
    const file = matter.stringify(`\n${serializeBody(conv.messages)}`, frontmatter)
    await fs.writeFile(path.join(dir, 'conversation.md'), file, 'utf8')
    this.indexById.set(conv.id, dir)
  }

  /** Decode any data-URL images and write them under <dir>/attachments/. */
  private async writeImages(dir: string, messages: ChatMessage[]): Promise<void> {
    const images = messages.flatMap((m) => m.images ?? [])
    if (images.length === 0) return
    const adir = path.join(dir, 'attachments')
    await fs.mkdir(adir, { recursive: true })
    for (const img of images) {
      const buf = img.url.startsWith('data:') ? dataUrlToBuffer(img.url) : null
      if (buf) await fs.writeFile(path.join(adir, img.filename), buf)
    }
  }

  async list(): Promise<ConversationSummary[]> {
    const files = await this.walk(this.conversationsDir)
    const summaries: ConversationSummary[] = []
    for (const file of files) {
      try {
        const raw = await fs.readFile(file, 'utf8')
        const { data } = matter(raw)
        const fm = data as Partial<ConversationFrontmatter>
        if (!fm.id || !fm.title) continue
        this.indexById.set(fm.id, path.dirname(file))
        summaries.push({
          id: fm.id,
          title: fm.title,
          updated: fm.updated ?? fm.created ?? '',
          model: fm.model,
          tags: fm.tags ?? [],
        })
      } catch {
        // skip unreadable/partial files
      }
    }
    return summaries.sort((a, b) => (a.updated < b.updated ? 1 : -1))
  }

  async load(id: string): Promise<Conversation | null> {
    let dir = this.indexById.get(id)
    if (!dir) {
      await this.list() // populate index
      dir = this.indexById.get(id)
    }
    if (!dir) return null
    const file = path.join(dir, 'conversation.md')
    const raw = await fs.readFile(file, 'utf8').catch(() => null)
    if (raw === null) return null
    const { data, content } = matter(raw)
    const fm = data as ConversationFrontmatter
    const messages = parseBody(content, fm.id)
    await this.hydrateImages(dir, messages)
    return {
      ...fm,
      tags: fm.tags ?? [],
      dir,
      messages,
    }
  }

  /** Read attachment files back into data URLs so the renderer can display them. */
  private async hydrateImages(dir: string, messages: ChatMessage[]): Promise<void> {
    for (const m of messages) {
      if (!m.images) continue
      const hydrated: MessageImage[] = []
      for (const img of m.images) {
        try {
          const buf = await fs.readFile(path.join(dir, 'attachments', img.filename))
          hydrated.push({ ...img, url: `data:${img.mediaType};base64,${buf.toString('base64')}` })
        } catch {
          // attachment missing — drop it
        }
      }
      m.images = hydrated.length ? hydrated : undefined
    }
  }

  async delete(id: string): Promise<void> {
    const dir = this.indexById.get(id)
    if (!dir) return
    await fs.rm(dir, { recursive: true, force: true })
    this.indexById.delete(id)
  }

  private async walk(dir: string): Promise<string[]> {
    const out: string[] = []
    let entries: import('node:fs').Dirent[]
    try {
      entries = await fs.readdir(dir, { withFileTypes: true })
    } catch {
      return out
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        out.push(...(await this.walk(full)))
      } else if (entry.name === 'conversation.md') {
        out.push(full)
      }
    }
    return out
  }
}
