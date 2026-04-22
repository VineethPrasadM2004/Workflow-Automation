import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type {
  AnomalyRecord,
  ApiEnvelope,
  BreakdownPoint,
  BudgetRecord,
  ExplorerRow,
  FinOpsSummary,
  ForecastRecord,
  RecommendationRecord,
  ResourceInsightRecord,
  SpendPoint,
} from "@/lib/finops/types"

export interface FinOpsMeta {
  seed: number
  range: { from: string; to: string; period: string }
}

async function fetchApi<T>(path: string): Promise<T> {
  const url = path.startsWith("/") ? path : `/${path}`
  const res = await fetch(url, { credentials: "include" })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error((err as { error?: string }).error ?? res.statusText)
  }
  return res.json()
}

async function postApi<T>(path: string, body?: unknown): Promise<T> {
  const url = path.startsWith("/") ? path : `/${path}`
  const hasBody = body !== undefined && body !== null
  const res = await fetch(url, {
    method: "POST",
    credentials: "include",
    headers: hasBody ? { "Content-Type": "application/json" } : undefined,
    body: hasBody ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error((err as { error?: string }).error ?? res.statusText)
  }
  return res.json()
}

function qp(params: Record<string, string | number | boolean | undefined>) {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === "") continue
    sp.set(k, String(v))
  }
  const s = sp.toString()
  return s ? `?${s}` : ""
}

export function useFinOpsMeta() {
  return useQuery({
    queryKey: ["finops", "meta"],
    queryFn: () => fetchApi<ApiEnvelope<FinOpsMeta>>(`/api/finops/meta`).then((r) => r.data),
    staleTime: 60_000,
  })
}

export function useFinOpsSummary(params?: { period?: string; seed?: number }) {
  return useQuery({
    queryKey: ["finops", "summary", params ?? {}],
    queryFn: () =>
      fetchApi<ApiEnvelope<FinOpsSummary>>(`/api/finops/summary${qp(params ?? {})}`).then((r) => r.data),
    staleTime: 30_000,
    refetchInterval: 60_000,
  })
}

export function useFinOpsSpendSeries(params?: {
  from?: string
  to?: string
  service?: string
  environment?: string
  team?: string
}) {
  return useQuery({
    queryKey: ["finops", "timeseries", params ?? {}],
    queryFn: () =>
      fetchApi<ApiEnvelope<SpendPoint[]>>(`/api/finops/timeseries${qp(params ?? {})}`).then((r) => r.data),
    staleTime: 30_000,
  })
}

export function useFinOpsBreakdown(params?: {
  from?: string
  to?: string
  view?: "service" | "environment" | "utilization"
  service?: string
  environment?: string
  team?: string
}) {
  return useQuery({
    queryKey: ["finops", "breakdown", params ?? {}],
    queryFn: () =>
      fetchApi<ApiEnvelope<BreakdownPoint[]>>(`/api/finops/breakdown${qp(params ?? {})}`).then((r) => r.data),
    staleTime: 30_000,
  })
}

export function useFinOpsAnomalies(params?: {
  from?: string
  to?: string
  severity?: "low" | "medium" | "high"
  service?: string
  limit?: number
}) {
  return useQuery({
    queryKey: ["finops", "anomalies", params ?? {}],
    queryFn: () =>
      fetchApi<ApiEnvelope<AnomalyRecord[]>>(`/api/finops/anomalies${qp(params ?? {})}`).then((r) => r.data),
    staleTime: 15_000,
    refetchInterval: 60_000,
  })
}

export function useFinOpsRecommendations(params?: { seed?: number; limit?: number }) {
  return useQuery({
    queryKey: ["finops", "recommendations", params ?? {}],
    queryFn: () =>
      fetchApi<ApiEnvelope<RecommendationRecord[]>>(`/api/finops/recommendations${qp(params ?? {})}`).then((r) => r.data),
    staleTime: 60_000,
  })
}

export function useGenerateFinOpsAnomalyExplanation() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id }: { id: string }) => {
      return postApi<ApiEnvelope<{ id: string; explanation: string }>>(`/api/finops/anomalies/${id}/generate-explanation`)
    },
    onSuccess: (res) => {
      const next = res?.data
      if (next?.id && typeof next.explanation === "string") {
        // Patch all cached anomaly lists (regardless of filter params)
        qc.setQueriesData({ queryKey: ["finops", "anomalies"], exact: false }, (old: unknown) => {
          const arr = Array.isArray(old) ? old : null
          if (!arr) return old
          return arr.map((a: any) => (a?.id === next.id ? { ...a, explanation: next.explanation } : a))
        })
      }
      qc.invalidateQueries({ queryKey: ["finops", "anomalies"] })
    },
  })
}

export function useGenerateFinOpsRecommendationDetails() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id }: { id: string }) => {
      return postApi<ApiEnvelope<{ id: string; details: unknown }>>(`/api/finops/recommendations/${id}/generate-details`)
    },
    onSuccess: (res) => {
      const next = res?.data
      if (next?.id && next.details !== undefined) {
        qc.setQueriesData({ queryKey: ["finops", "recommendations"] }, (old: unknown) => {
          const arr = Array.isArray(old) ? old : null
          if (!arr) return old
          return arr.map((r: any) => (r?.id === next.id ? { ...r, details: next.details } : r))
        })
      }
      qc.invalidateQueries({ queryKey: ["finops", "recommendations"] })
    },
  })
}

export function useFinOpsForecast(params?: { period?: string; services?: string }) {
  return useQuery({
    queryKey: ["finops", "forecast", params ?? {}],
    queryFn: () => fetchApi<ApiEnvelope<ForecastRecord[]>>(`/api/finops/forecast${qp(params ?? {})}`).then((r) => r.data),
    staleTime: 60_000,
  })
}

export function useFinOpsResources(params?: { seed?: number; environment?: string; team?: string; limit?: number }) {
  return useQuery({
    queryKey: ["finops", "resources", params ?? {}],
    queryFn: () => fetchApi<ApiEnvelope<ResourceInsightRecord[]>>(`/api/finops/resources${qp(params ?? {})}`).then((r) => r.data),
    staleTime: 30_000,
    refetchInterval: 60_000,
  })
}

export function useFinOpsBudgets(params?: { period?: string }) {
  return useQuery({
    queryKey: ["finops", "budgets", params ?? {}],
    queryFn: () => fetchApi<ApiEnvelope<BudgetRecord[]>>(`/api/finops/budgets${qp(params ?? {})}`).then((r) => r.data),
    staleTime: 60_000,
  })
}

export interface ExplorerResponse {
  series: SpendPoint[]
  rows: ExplorerRow[]
}

export function useFinOpsExplorer(params?: {
  from?: string
  to?: string
  service?: string
  environment?: string
  team?: string
}) {
  return useQuery({
    queryKey: ["finops", "explorer", params ?? {}],
    queryFn: () =>
      fetchApi<ApiEnvelope<ExplorerResponse>>(`/api/finops/explorer${qp(params ?? {})}`).then((r) => r.data),
    staleTime: 30_000,
  })
}

