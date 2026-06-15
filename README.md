# Renegade

> AI free for everyone — democratized, running on-prem, without the possibility to disable access.

A drop-in replacement for the ChatGPT / Claude desktop apps, built around **open-source local models** (via a self-managed Ollama) with optional cloud models (Groq / OpenAI / Claude / any OpenAI-compatible endpoint) behind your own API keys. macOS, Electron, TypeScript.

## Principles

1. **No auth wall, no remote kill-switch.** The app keeps working offline with local models.
2. **Seamless onboarding.** A user with no Ollama installed reaches a working chat without touching a terminal — Renegade installs and supervises Ollama for them.
3. **Your data is yours.** Chats are plain Markdown files in a vault you control (Obsidian-friendly).

## Architecture

Three processes inside one Electron app:

- **main** — app/window lifecycle, owns the macOS Keychain (API keys), forks & supervises the daemon, kills the process tree on quit.
- **daemon** (`@renegade/daemon`, Fastify on `127.0.0.1`) — execution layer: routes chat to providers via the Vercel AI SDK, supervises the Ollama sidecar, serves the model store, reads/writes the Markdown vault.
- **renderer** (React 19 + Vite + Tailwind) — the UI; streams tokens directly from the daemon over SSE.

```
packages/
  types/   shared TS types + Zod schemas (the cross-process contract)
  core/    provider registry, Ollama supervisor, model catalog, vault store
  daemon/  Fastify HTTP shell over core (bundled to a single .cjs)
  ui/      React component library + design tokens + fonts
apps/
  desktop/ Electron app (electron-vite + electron-builder)
```

## Develop

```bash
pnpm install
pnpm dev          # builds the daemon, watches it, and launches the Electron app
pnpm typecheck
pnpm package      # unsigned .dmg in apps/desktop/dist (signing deferred)
```

Requires Node ≥ 22.12 and pnpm (via corepack).
