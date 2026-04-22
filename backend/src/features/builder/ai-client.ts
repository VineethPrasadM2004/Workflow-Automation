import { env } from "../../env.js"

function withTimeout(ms: number) {
  const controller = new AbortController()
  const t = setTimeout(() => controller.abort(), ms)
  return { controller, cancel: () => clearTimeout(t) }
}

export class AiServiceHttpError extends Error {
  status: number
  bodyText: string
  constructor(status: number, bodyText: string) {
    super(`AI service error ${status}: ${bodyText || "(empty)"}`)
    this.name = "AiServiceHttpError"
    this.status = status
    this.bodyText = bodyText
  }
}

async function postJson<T>(
  path: string,
  body: unknown,
  timeoutMs = 90_000,
  extraHeaders?: Record<string, string | undefined>
): Promise<T> {
  const url = `${env.AI_SERVICE_BASE_URL.replace(/\/$/, "")}${path.startsWith("/") ? path : `/${path}`}`
  // Gemini + large JSON can exceed 90s; builder routes pass a longer budget.
  const { controller, cancel } = withTimeout(timeoutMs)
  try {
    // Do not retry 429 here: each retry is another full Gemini call upstream and burns free-tier quota.
    let res: Response
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(extraHeaders ?? {}) },
        body: JSON.stringify(body),
        signal: controller.signal,
      })
    } catch (e) {
      throw new AiServiceHttpError(502, (e as Error)?.message ?? "Failed to reach AI service")
    }
    if (!res.ok) {
      const text = await res.text().catch(() => "")
      let message = text?.trim() || res.statusText
      if (text) {
        try {
          const j = JSON.parse(text) as { message?: string; error?: string; detail?: unknown }
          if (typeof j?.message === "string" && j.message.trim()) message = j.message.trim()
          else if (j?.detail !== undefined) message = typeof j.detail === "string" ? j.detail : JSON.stringify(j.detail)
        } catch {
          /* use text as-is */
        }
      }
      throw new AiServiceHttpError(res.status, message)
    }
    const raw = await res.text().catch(() => "")
    try {
      return JSON.parse(raw) as T
    } catch {
      throw new AiServiceHttpError(502, raw || "AI service returned non-JSON response")
    }
  } finally {
    cancel()
  }
}

function timeoutForPromptOptions(_payload: BuilderPromptOptionsInput) {
  // Phase-2 prompt-options can be heavy (it expands a chosen template prompt into nodes/edges).
  // Give long prompts more headroom to avoid AbortController cancellations.
  const s = `${_payload.userIntent ?? ""}\n${_payload.currentEditableTemplatePrompt ?? ""}`
  if (s.length > 2500) return 420_000
  if (s.length > 1400) return 300_000
  return BUILDER_AI_OPTIONS_MS
}

export type BuilderPromptOptionsInput = {
  userIntent: string
  diagramType?: string
  currentEditableTemplatePrompt?: string | null
  optionsCount?: number
  maxNodes?: number
}

export type BuilderNodeDraft = {
  nodeKindId: string
  label: string
  description?: string
  shape?: string
  config?: Record<string, unknown>
}

export type BuilderEdgeDraft = {
  fromIndex: number
  toIndex: number
  /** Short relationship text shown on the edge. */
  label?: string
}

export type BuilderDraft = {
  diagramType?: string
  nodes: BuilderNodeDraft[]
  edges: BuilderEdgeDraft[]
}

export type BuilderPromptOption = {
  optionId: string
  title: string
  templatePrompt: string
  model2Input: BuilderDraft
}

export type BuilderPromptOptionsOutput = {
  options: BuilderPromptOption[]
}

// For long prompts, final generation can take longer. Keep options snappy but allow
// final generation enough headroom to avoid AbortController cancellations.
const BUILDER_AI_OPTIONS_MS = 210_000
const BUILDER_AI_FINAL_MS = 600_000

export async function promptBuilderOptions(payload: BuilderPromptOptionsInput) {
  return postJson<BuilderPromptOptionsOutput>("/builder/ai/prompt-options", payload, BUILDER_AI_OPTIONS_MS)
}

export async function promptBuilderOptionsWithHeaders(payload: BuilderPromptOptionsInput, headers: Record<string, string | undefined>) {
  return postJson<BuilderPromptOptionsOutput>("/builder/ai/prompt-options", payload, timeoutForPromptOptions(payload), headers)
}

export type BuilderGenerateFinalInput = {
  /** Empty when generation should follow only the editable template prompt. */
  userIntent?: string
  diagramType?: string
  currentEditableTemplatePrompt?: string | null
  model2Input: BuilderDraft
  maxNodes?: number
}

export type BuilderGenerateFinalOutput = BuilderDraft & {
  diagramType?: string
  /** Human-readable architecture analysis shown after generation */
  designNotes?: string
}

export async function generateBuilderFinal(payload: BuilderGenerateFinalInput) {
  return postJson<BuilderGenerateFinalOutput>("/builder/ai/generate-final", payload, BUILDER_AI_FINAL_MS)
}

export async function generateBuilderFinalWithHeaders(payload: BuilderGenerateFinalInput, headers: Record<string, string | undefined>) {
  return postJson<BuilderGenerateFinalOutput>("/builder/ai/generate-final", payload, BUILDER_AI_FINAL_MS, headers)
}

