import { auth } from '@ai-sdk/mcp'
import type {
  OAuthAuthorizationServerInformation,
  OAuthClientInformation,
  OAuthClientMetadata,
  OAuthClientProvider,
  OAuthTokens,
} from '@ai-sdk/mcp'

/** Persistent per-integration OAuth state (tokens survive restarts). */
export interface OAuthRecord {
  tokens?: OAuthTokens
  clientInfo?: OAuthClientInformation
  asInfo?: OAuthAuthorizationServerInformation
  codeVerifier?: string
  state?: string
}

/** Pluggable persistence for ONE integration's OAuth state. */
export interface OAuthRecordStore {
  get(): Promise<OAuthRecord>
  set(rec: OAuthRecord): Promise<void>
  clear(): Promise<void>
}

/**
 * Implements @ai-sdk/mcp's OAuthClientProvider for a generic, PKCE public client
 * with dynamic client registration. `redirectToAuthorization` doesn't navigate —
 * it captures the URL so the caller can open it in the user's browser.
 * Backed by an injected store so tokens/clientInfo/AS-info persist.
 */
export class StoredOAuthProvider implements OAuthClientProvider {
  /** Set by redirectToAuthorization during a start flow; read by the caller. */
  pendingAuthUrl?: string

  constructor(
    private readonly store: OAuthRecordStore,
    /** Loopback callback URL — MUST be byte-identical in authorize + exchange. */
    private readonly _redirectUrl: string,
    private readonly opts: { clientName?: string; scope?: string } = {},
  ) {}

  get redirectUrl(): string {
    return this._redirectUrl
  }

  get clientMetadata(): OAuthClientMetadata {
    return {
      client_name: this.opts.clientName ?? 'Renegade',
      redirect_uris: [this._redirectUrl],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none', // public client (PKCE)
      ...(this.opts.scope ? { scope: this.opts.scope } : {}),
    }
  }

  private async patch(p: Partial<OAuthRecord>): Promise<void> {
    await this.store.set({ ...(await this.store.get()), ...p })
  }

  async tokens(): Promise<OAuthTokens | undefined> {
    return (await this.store.get()).tokens
  }
  async saveTokens(tokens: OAuthTokens): Promise<void> {
    await this.patch({ tokens })
  }
  async clientInformation(): Promise<OAuthClientInformation | undefined> {
    return (await this.store.get()).clientInfo
  }
  async saveClientInformation(clientInfo: OAuthClientInformation): Promise<void> {
    await this.patch({ clientInfo })
  }
  async authorizationServerInformation(): Promise<OAuthAuthorizationServerInformation | undefined> {
    return (await this.store.get()).asInfo
  }
  async saveAuthorizationServerInformation(asInfo: OAuthAuthorizationServerInformation): Promise<void> {
    await this.patch({ asInfo })
  }
  async saveCodeVerifier(codeVerifier: string): Promise<void> {
    await this.patch({ codeVerifier })
  }
  async codeVerifier(): Promise<string> {
    const v = (await this.store.get()).codeVerifier
    if (!v) throw new Error('Missing PKCE code_verifier')
    return v
  }
  state(): string {
    return globalThis.crypto.randomUUID()
  }
  async saveState(state: string): Promise<void> {
    await this.patch({ state })
  }
  async storedState(): Promise<string | undefined> {
    return (await this.store.get()).state
  }
  async invalidateCredentials(scope: 'all' | 'client' | 'tokens' | 'verifier'): Promise<void> {
    if (scope === 'all') return this.store.clear()
    const rec = await this.store.get()
    if (scope === 'tokens') rec.tokens = undefined
    if (scope === 'client') rec.clientInfo = undefined
    if (scope === 'verifier') rec.codeVerifier = undefined
    await this.store.set(rec)
  }
  redirectToAuthorization(url: URL): void {
    this.pendingAuthUrl = url.toString()
  }
}

/**
 * Begin an OAuth flow. Returns the authorization URL to open in the user's
 * browser, or null if a valid/refreshable token already exists (no UI needed).
 */
export async function startOAuth(
  serverUrl: string,
  provider: StoredOAuthProvider,
  scope?: string,
): Promise<string | null> {
  const result = await auth(provider, { serverUrl, ...(scope ? { scope } : {}) })
  if (result === 'AUTHORIZED') return null // already had usable tokens
  return provider.pendingAuthUrl ?? null
}

/** Finish the flow with the code (and state) captured at the loopback callback. */
export async function completeOAuth(
  serverUrl: string,
  provider: StoredOAuthProvider,
  code: string,
  state?: string,
): Promise<void> {
  const result = await auth(provider, {
    serverUrl,
    authorizationCode: code,
    ...(state ? { callbackState: state } : {}),
  })
  if (result !== 'AUTHORIZED') throw new Error(`OAuth did not complete (got ${result})`)
}
