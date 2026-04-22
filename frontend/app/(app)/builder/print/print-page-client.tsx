"use client"

import { useEffect, useMemo, useState } from "react"
import { useSearchParams } from "next/navigation"
import { BuilderPrintClient } from "./print-client"

type WorkflowApi = {
  id: string
  name?: string | null
  nodes?: unknown[]
  edges?: unknown[]
}

async function fetchWorkflow(id: string, token?: string) {
  const apiBaseRaw = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "").toString().trim()
  const apiBase = apiBaseRaw || "http://localhost:3001"
  const url = `${apiBase.replace(/\/$/, "")}/api/workflows/${encodeURIComponent(id)}${token ? `?token=${encodeURIComponent(token)}` : ""}`
  const res = await fetch(url, { credentials: "include" })
  if (!res.ok) throw new Error(await res.text().catch(() => res.statusText))
  const j = (await res.json()) as { data?: WorkflowApi }
  return j.data as WorkflowApi
}

export function BuilderPrintPageClient() {
  const sp = useSearchParams()
  const id = (sp.get("id") ?? "").trim()
  const token = (sp.get("token") ?? "").trim()

  const [wf, setWf] = useState<WorkflowApi | null>(null)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        setErr(null)
        if (!id) {
          setWf(null)
          return
        }
        const data = await fetchWorkflow(id, token || undefined)
        if (!alive) return
        setWf(data)
      } catch (e) {
        if (!alive) return
        setErr((e as Error)?.message ?? "Failed to load workflow")
      }
    })()
    return () => {
      alive = false
    }
  }, [id, token])

  const nodes = useMemo(() => (Array.isArray(wf?.nodes) ? wf?.nodes : []), [wf?.nodes])
  const edges = useMemo(() => (Array.isArray(wf?.edges) ? wf?.edges : []), [wf?.edges])

  if (!id) {
    return <div className="bg-white text-black min-h-screen p-6 text-sm">Missing workflow id.</div>
  }
  if (err) {
    return <div className="bg-white text-black min-h-screen p-6 text-sm">Failed to load workflow: {err}</div>
  }

  return <BuilderPrintClient nodes={nodes} edges={edges} />
}

