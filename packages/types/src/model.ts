import { z } from 'zod'

/** A locally-installed Ollama model (shape mirrors `GET /api/tags`). */
export const LocalModel = z.object({
  name: z.string(),
  size: z.number().optional(),
  digest: z.string().optional(),
  parameterSize: z.string().optional(),
  quantization: z.string().optional(),
  family: z.string().optional(),
  modifiedAt: z.string().optional(),
})
export type LocalModel = z.infer<typeof LocalModel>

/** A model currently loaded in memory (mirrors `GET /api/ps`). */
export const LoadedModel = z.object({
  name: z.string(),
  sizeVram: z.number().optional(),
  expiresAt: z.string().optional(),
})
export type LoadedModel = z.infer<typeof LoadedModel>

/** An entry in the curated/in-app model store catalog. */
export const CatalogModel = z.object({
  /** Ollama pull name, e.g. `llama3.2:3b`. */
  name: z.string(),
  displayName: z.string(),
  description: z.string(),
  /** Rough download size label, e.g. "2.0 GB". */
  sizeLabel: z.string().optional(),
  parameterSize: z.string().optional(),
  family: z.string().optional(),
  /** Capability hints to gate UI: 'vision' | 'tools' | 'embedding' | 'thinking'. */
  capabilities: z.array(z.string()).default([]),
  /** Surface a few as "recommended starter" models in onboarding. */
  recommended: z.boolean().default(false),
})
export type CatalogModel = z.infer<typeof CatalogModel>

/**
 * Streaming pull progress (one event per NDJSON line from Ollama `/api/pull`).
 * `percent` is derived (completed/total) for convenience.
 */
export const PullProgress = z.object({
  status: z.string(),
  digest: z.string().optional(),
  total: z.number().optional(),
  completed: z.number().optional(),
  percent: z.number().min(0).max(100).optional(),
  done: z.boolean().default(false),
  error: z.string().optional(),
})
export type PullProgress = z.infer<typeof PullProgress>
