import { env } from "../../env.js"

function withTimeout(ms: number) {
  const controller = new AbortController()
  const t = setTimeout(() => controller.abort(), ms)
  return { controller, cancel: () => clearTimeout(t) }
}

async function postJson<T>(path: string, body: unknown): Promise<T> {
  const url = `${env.AI_SERVICE_BASE_URL.replace(/\/$/, "")}${path.startsWith("/") ? path : `/${path}`}`
  const { controller, cancel } = withTimeout(12_000)
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    if (!res.ok) {
      const text = await res.text().catch(() => "")
      throw new Error(`AI service error ${res.status}: ${text || res.statusText}`)
    }
    return (await res.json()) as T
  } finally {
    cancel()
  }
}

export interface FinOpsAnomalyExplainInput {
  service: string
  occurredAt: string
  severity: "low" | "medium" | "high"
  expectedCost: number
  actualCost: number
  environment?: string | null
  team?: string | null
  correlatedExecutions?: { id: string; startedAt?: string | null; status?: string | null; workflowName?: string | null }[]
}

export interface FinOpsAnomalyExplainOutput {
  explanation: string
  confidence: number
  drivers: string[]
  nextActions: string[]
  model: string
}

export async function explainAnomaly(payload: FinOpsAnomalyExplainInput) {
  return postJson<FinOpsAnomalyExplainOutput>("/finops/anomaly/explain", payload)
}

export interface FinOpsRecommendationEnrichInput {
  type: string
  title: string
  message: string
  service: string
  priority: "low" | "medium" | "high"
  estimatedSavings: number
  environment?: string | null
  team?: string | null
  relatedExecution?: { id: string; startedAt?: string | null; status?: string | null; workflowName?: string | null } | null
}

export interface FinOpsRecommendationEnrichOutput {
  summary: string
  steps: string[]
  riskLevel: "low" | "medium" | "high"
  confidence: number
  model: string
}

export async function enrichRecommendation(payload: FinOpsRecommendationEnrichInput) {
  return postJson<FinOpsRecommendationEnrichOutput>("/finops/recommendation/enrich", payload)
}

