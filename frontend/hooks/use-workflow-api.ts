import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { DiagramType } from "@/stores/builder-store"

async function fetchApi<T>(path: string, options?: RequestInit): Promise<T> {
  const apiBaseRaw = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "").toString().trim()
  // Backend runs on 3001 in this repo's Docker/dev setup.
  const apiBase = apiBaseRaw || "http://localhost:3001"
  // Prefer calling the Fastify backend directly. Next's rewrite proxy was intermittently failing
  // with "socket hang up / ECONNRESET" for builder AI calls (Gemini takes a while).
  const url =
    path.startsWith("/api/")
      ? `${apiBase.replace(/\/$/, "")}${path}`
      : path.startsWith("/")
        ? path
        : `/${path}`
  const hasBody = options?.body !== undefined && options?.body !== null
  const res = await fetch(url, {
    ...options,
    credentials: "include",
    headers: {
      ...(hasBody ? { "Content-Type": "application/json" } : {}),
      ...options?.headers,
    },
  })
  if (!res.ok) {
    const errJson = await res.json().catch(() => null) as null | { error?: string; message?: string }
    if (errJson?.error || errJson?.message) {
      throw new Error(errJson.message ?? errJson.error)
    }
    const errText = await res.text().catch(() => "")
    throw new Error(errText || res.statusText)
  }
  if (res.status === 204) {
    return {} as T
  }
  return res.json()
}

export function useWorkflows() {
  return useQuery({
    queryKey: ["workflows"],
    queryFn: () => fetchApi<{ data: unknown[] }>("/api/workflows").then((r) => r.data),
  })
}

export function useWorkflow(id: string | null) {
  return useQuery({
    queryKey: ["workflow", id],
    queryFn: () => fetchApi<{ data: unknown }>(`/api/workflows/${id}`).then((r) => r.data),
    enabled: !!id,
    // Refetches used to re-run builder hydration and wipe unsaved edges; hydration is id-gated now, but fewer refetches is still safer.
    refetchOnWindowFocus: false,
  })
}

export function useWorkflowDraft(id: string | null) {
  return useQuery({
    queryKey: ["workflow-draft", id],
    queryFn: () => fetchApi<{ data: { nodes: unknown; edges: unknown } }>(`/api/workflows/${id}`).then((r) => ({ nodes: (r.data as any).nodes ?? [], edges: (r.data as any).edges ?? [] })),
    enabled: !!id,
  })
}

export function useSaveDraft(workflowId: string | null) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (payload: { nodes: unknown[]; edges: unknown[] }) => {
      if (!workflowId) throw new Error("No workflow ID")
      return fetchApi<{ data: unknown }>(`/api/workflows/${workflowId}/save`, {
        method: "POST",
        body: JSON.stringify(payload),
      })
    },
    onSuccess: () => {
      if (workflowId) qc.invalidateQueries({ queryKey: ["workflow", workflowId] })
    },
  })
}

export function useValidateWorkflow() {
  return useMutation({
    mutationFn: async ({
      workflowId,
      nodes,
      edges,
    }: {
      workflowId: string
      nodes: unknown[]
      edges: unknown[]
    }) =>
      fetchApi<{ data: { valid: boolean; errors: { code: string; message: string; nodeId?: string }[]; warnings: unknown[] } }>(
        `/api/workflows/${workflowId}/validate`,
        { method: "POST", body: JSON.stringify({ nodes, edges }) }
      ).then((r) => r.data),
  })
}

export function usePublishWorkflow(workflowId: string | null) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (_payload: { nodes: unknown[]; edges: unknown[]; changeNotes?: string }) => {
      if (!workflowId) throw new Error("No workflow ID")
      return fetchApi<{ data: unknown }>(`/api/workflows/${workflowId}/export-pdf`, {
        method: "POST",
        body: JSON.stringify({}),
      })
    },
    onSuccess: () => {
      if (workflowId) {
        qc.invalidateQueries({ queryKey: ["workflow", workflowId] })
        qc.invalidateQueries({ queryKey: ["workflows"] })
      }
    },
  })
}

export function useTestRunWorkflow(workflowId: string | null) {
  return useMutation({
    mutationFn: async (payload: { nodes: unknown[]; edges: unknown[]; payload?: Record<string, unknown> }) => {
      if (!workflowId) throw new Error("No workflow ID")
      return fetchApi<{ data: unknown }>(`/api/workflows/${workflowId}/test-run`, {
        method: "POST",
        body: JSON.stringify(payload),
      })
    },
  })
}

export function useCreateWorkflow() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (payload: {
      name: string
      key?: string
      description?: string
      category?: string
      tags?: string[]
      diagramType?: DiagramType
    }) =>
      fetchApi<{ data: { id: string } }>("/api/workflows", {
        method: "POST",
        body: JSON.stringify(payload),
      }).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["workflows"] }),
  })
}

export function useCloneWorkflow(id: string | null) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      if (!id) throw new Error("No workflow ID")
      return fetchApi<{ data: { id: string } }>(`/api/workflows/${id}/clone`, { method: "POST" }).then((r) => r.data)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["workflows"] }),
  })
}

export function useDuplicateWorkflow() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      if (!id) throw new Error("No workflow ID")
      return fetchApi<{ data: { id: string } }>(`/api/workflows/${id}/clone`, {
        method: "POST",
      }).then((r) => r.data)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["workflows"] }),
  })
}

export function useDeleteWorkflow() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      if (!id) throw new Error("No workflow ID")
      await fetchApi<unknown>(`/api/workflows/${id}`, { method: "DELETE" })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["workflows"] })
    },
  })
}

export function useImportWorkflow() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (payload: {
      name: string
      key: string
      nodes: unknown[]
      edges: unknown[]
      description?: string
      category?: string
      tags?: string[]
    }) =>
      fetchApi<{ data: { id: string } }>("/api/workflows/import", {
        method: "POST",
        body: JSON.stringify(payload),
      }).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["workflows"] }),
  })
}

export function useTemplates(enabled = true) {
  return useQuery({
    queryKey: ["templates"],
    queryFn: () => fetchApi<{ data: unknown[] }>("/api/templates").then((r) => r.data),
    enabled,
  })
}

export function useCreateFromTemplate() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (payload: { templateId: string; name: string; key?: string }) =>
      fetchApi<{ data: { id: string } }>("/api/workflows/from-template", {
        method: "POST",
        body: JSON.stringify(payload),
      }).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["workflows"] }),
  })
}

export function useSaveAsTemplate(workflowId: string | null) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (payload: {
      templateName: string
      templateDescription?: string
      templateCategory?: string
    }) => {
      if (!workflowId) throw new Error("No workflow ID")
      return fetchApi<{ data: unknown }>("/api/templates/from-workflow", {
        method: "POST",
        body: JSON.stringify({ workflowId, ...payload }),
      })
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["templates"] }),
  })
}

export function useArchiveWorkflow(workflowId: string | null) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      if (!workflowId) throw new Error("No workflow ID")
      return fetchApi<{ data: unknown }>(`/api/workflows/${workflowId}`, { method: "PATCH", body: JSON.stringify({}) })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["workflows"] })
      if (workflowId) qc.invalidateQueries({ queryKey: ["workflow", workflowId] })
    },
  })
}

// -----------------------------
// Builder AI (Model 1/2 Gemini)
// -----------------------------

export type BuilderAiNodeDraft = {
  nodeKindId: string
  label: string
  description?: string
  shape?: string
  config?: Record<string, unknown>
}

export type BuilderAiEdgeDraft = {
  fromIndex: number
  toIndex: number
}

export type BuilderAiDraft = {
  diagramType?: DiagramType | string
  nodes: BuilderAiNodeDraft[]
  edges: BuilderAiEdgeDraft[]
}

export type BuilderAiPromptOption = {
  optionId: string
  title: string
  templatePrompt: string
  model2Input: BuilderAiDraft
}

export function useBuilderAiPromptOptions() {
  return useMutation({
    mutationFn: async (payload: {
      userIntent: string
      diagramType?: DiagramType
      currentEditableTemplatePrompt?: string | null
      optionsCount?: number
      maxNodes?: number
      /** Optional; omit to use server default (Gemini + API fallbacks). groq / openrouter force that tier. */
      aiProviderForced?: "gemini" | "groq" | "openrouter"
      aiAllowFallback?: boolean
    }) => {
      const { aiProviderForced, aiAllowFallback, ...body } = payload as any
      return fetchApi<{ data: { options: BuilderAiPromptOption[] } }>("/api/builder/ai/prompt-options", {
        method: "POST",
        headers: {
          ...(aiProviderForced ? { "x-ai-provider-forced": String(aiProviderForced) } : {}),
          ...(aiAllowFallback === false ? { "x-ai-allow-fallback": "0" } : {}),
        },
        body: JSON.stringify(body),
      }).then((r) => r.data)
    },
  })
}

export function useBuilderAiGenerateFinal() {
  return useMutation({
    mutationFn: async (payload: {
      /** Omit or leave empty when the diagram should follow only `currentEditableTemplatePrompt`. */
      userIntent?: string
      diagramType?: DiagramType
      currentEditableTemplatePrompt?: string | null
      model2Input: BuilderAiDraft
      maxNodes?: number
      /** Optional; omit to use server default (Gemini + API fallbacks). groq / openrouter force that tier. */
      aiProviderForced?: "gemini" | "groq" | "openrouter"
      aiAllowFallback?: boolean
    }) => {
      const { aiProviderForced, aiAllowFallback, ...body } = payload as any
      return fetchApi<{
        data: {
          diagramType: string
          nodes: unknown[]
          edges: unknown[]
          designNotes?: string
        }
      }>("/api/builder/ai/generate-final", {
        method: "POST",
        headers: {
          ...(aiProviderForced ? { "x-ai-provider-forced": String(aiProviderForced) } : {}),
          ...(aiAllowFallback === false ? { "x-ai-allow-fallback": "0" } : {}),
        },
        body: JSON.stringify(body),
      }).then((r) => r.data)
    },
  })
}

// -----------------------------
// Executions
// -----------------------------

export type ExecutionStatus = "queued" | "running" | "success" | "failed" | "retrying" | "cancelled"

export interface ExecutionListItem {
  id: string
  workflowId: string
  workflow: string
  version: number | null
  triggerType: string
  status: ExecutionStatus
  startedAt: string | null
  endedAt: string | null
  retryCount: number
}

export interface ExecutionDetailsNodeExecution {
  id: string
  nodeId: string
  nodeType: string
  status: string
  startedAt: string
  endedAt: string | null
  output: unknown | null
  error: string | null
}

export interface ExecutionLog {
  id: string
  nodeId: string | null
  level: string
  message: string
  timestamp: string
}

export interface ExecutionDetails {
  execution: {
    id: string
    workflowId: string
    workflow: string
    workflowVersionId: string | null
    triggerType: string
    triggerPayload: Record<string, unknown>
    status: ExecutionStatus
    startedAt: string | null
    endedAt: string | null
    retryCount: number
    errorMessage: string | null
    nodesSnapshot: unknown[]
    edgesSnapshot: unknown[]
  }
  nodeExecutions: ExecutionDetailsNodeExecution[]
  executionLogs: ExecutionLog[]
}

export function useExecutions(params?: { status?: string; workflowId?: string; q?: string; page?: number; pageSize?: number }) {
  return useQuery({
    queryKey: ["executions", params ?? {}],
    queryFn: async () => {
      const sp = new URLSearchParams()
      if (params?.status && params.status !== "all") sp.set("status", params.status)
      if (params?.workflowId) sp.set("workflowId", params.workflowId)
      if (params?.q) sp.set("q", params.q)
      if (params?.page) sp.set("page", String(params.page))
      if (params?.pageSize) sp.set("pageSize", String(params.pageSize))
      const qs = sp.toString()
      const res = await fetchApi<{ data: { items: any[] } }>(`/api/executions${qs ? `?${qs}` : ""}`)
      return res.data.items as ExecutionListItem[]
    },
  })
}

export function useExecution(id: string | null) {
  return useQuery({
    queryKey: ["execution", id],
    enabled: !!id,
    queryFn: async () => {
      const res = await fetchApi<{ data: ExecutionDetails }>(`/api/executions/${id}`)
      return res.data
    },
  })
}

export function useRunWorkflowExecution(workflowId: string | null) {
  return useMutation({
    mutationFn: async (payload?: { triggerType?: "manual" | "webhook" | "schedule"; triggerPayload?: Record<string, unknown> }) => {
      if (!workflowId) throw new Error("No workflow ID")
      return fetchApi<{ data: unknown }>(`/api/workflows/${workflowId}/run`, {
        method: "POST",
        body: JSON.stringify({
          triggerType: payload?.triggerType ?? "manual",
          triggerPayload: payload?.triggerPayload ?? {},
        }),
      })
    },
  })
}

export function useRetryExecution(executionId: string | null) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      if (!executionId) throw new Error("No execution ID")
      return fetchApi<{ data: { executionId: string } }>(`/api/executions/${executionId}/retry`, { method: "POST" })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["executions"] })
      qc.invalidateQueries({ queryKey: ["execution"] })
    },
  })
}
