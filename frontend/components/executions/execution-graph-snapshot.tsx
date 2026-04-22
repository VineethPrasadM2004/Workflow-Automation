"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import type { Edge } from "@xyflow/react"
import type { WorkflowNode } from "@/lib/workflow-graph/types"
import { computeStraightEdgePathForEdge, refreshEdgesHandles, normalizeWorkflowNode } from "@/lib/workflow-graph"
import { getNodeById } from "@/lib/node-registry"
import { useCustomNodes } from "@/lib/custom-nodes-context"
import { getNodeHeight, getNodeWidth } from "@/lib/workflow-graph/types"
import { WorkflowNodeShape } from "@/components/workflow/nodes/WorkflowNodeShape"
import { Box } from "lucide-react"
import { cn } from "@/lib/utils"

export function ExecutionGraphSnapshot(props: {
  nodesSnapshot: unknown[]
  edgesSnapshot: unknown[]
  nodeStatusById: Record<string, string>
}) {
  const { nodesSnapshot, edgesSnapshot, nodeStatusById } = props
  const scrollRef = useRef<HTMLDivElement>(null)
  const [scrollPos, setScrollPos] = useState({ left: 0, top: 0 })
  const customNodes = useCustomNodes()

  const nodes = useMemo(() => {
    return (Array.isArray(nodesSnapshot) ? nodesSnapshot : []).map((n) => normalizeWorkflowNode(n as any)) as WorkflowNode[]
  }, [nodesSnapshot])

  const edges = useMemo(() => {
    return refreshEdgesHandles(nodes, (Array.isArray(edgesSnapshot) ? edgesSnapshot : []) as any) as Edge[]
  }, [nodes, edgesSnapshot])

  const layout = useMemo(() => {
    const pad = 60
    if (nodes.length === 0) {
      return { originX: pad, originY: pad, w: 400, h: 300 }
    }
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity

    for (const n of nodes) {
      const x = n.position?.x ?? 0
      const y = n.position?.y ?? 0
      const w = getNodeWidth(n)
      const h = getNodeHeight(n)
      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x + w)
      maxY = Math.max(maxY, y + h)
    }

    if (!Number.isFinite(minX)) minX = 0
    if (!Number.isFinite(minY)) minY = 0
    if (!Number.isFinite(maxX)) maxX = 960
    if (!Number.isFinite(maxY)) maxY = 720

    const originX = pad - minX
    const originY = pad - minY
    return {
      originX,
      originY,
      w: Math.max(400, maxX - minX + pad * 2),
      h: Math.max(260, maxY - minY + pad * 2),
    }
  }, [nodes])

  // Track scroll so edge labels can be rendered in stable screen-space.
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    let raf = 0
    const onScroll = () => {
      if (raf) cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        setScrollPos({ left: el.scrollLeft, top: el.scrollTop })
      })
    }
    onScroll()
    el.addEventListener("scroll", onScroll, { passive: true })
    return () => {
      if (raf) cancelAnimationFrame(raf)
      el.removeEventListener("scroll", onScroll)
    }
  }, [])

  const edgeLabels = useMemo(() => {
    const out: Array<{ id: string; text: string; left: number; top: number }> = []
    const offPx = 14
    for (const edge of edges) {
      const source = nodes.find((n) => n.id === edge.source)
      const target = nodes.find((n) => n.id === edge.target)
      if (!source || !target) continue
      const label =
        (typeof (edge as any)?.data?.label === "string" ? String((edge as any).data.label) : null) ??
        (typeof (edge as any)?.label === "string" ? String((edge as any).label) : null)
      if (!label) continue
      const d = computeStraightEdgePathForEdge(
        { ...source, position: { x: source.position.x + layout.originX, y: source.position.y + layout.originY } } as any,
        { ...target, position: { x: target.position.x + layout.originX, y: target.position.y + layout.originY } } as any,
        edge as any
      )
      const nums = d.match(/-?\d+(\.\d+)?/g)?.map((s) => Number(s)) ?? []
      if (nums.length < 4) continue
      const x1 = nums[0]!
      const y1 = nums[1]!
      const x2 = nums[2]!
      const y2 = nums[3]!
      const dx = x2 - x1
      const dy = y2 - y1
      const len = Math.hypot(dx, dy) || 1
      const nx = -dy / len
      const ny = dx / len
      const mx = (x1 + x2) / 2 + nx * offPx
      const my = (y1 + y2) / 2 + ny * offPx
      const left = mx - scrollPos.left
      const top = my - scrollPos.top
      out.push({ id: edge.id, text: label, left, top })
    }
    return out
  }, [edges, layout.originX, layout.originY, nodes, scrollPos.left, scrollPos.top])

  return (
    <div ref={scrollRef} className="h-[400px] bg-muted rounded-lg border border-border overflow-auto relative">
      {/* Screen-space edge labels: stable while scrolling */}
      <div className="absolute inset-0 z-[5] pointer-events-none">
        {edgeLabels.map((l) => (
          <div
            key={l.id}
            className="absolute -translate-x-1/2 -translate-y-1/2"
            style={{ left: l.left, top: l.top }}
          >
            <div className="max-w-[200px] truncate whitespace-nowrap rounded-md border border-border bg-background/95 px-2 py-0.5 text-[11px] font-medium text-foreground shadow-sm">
              {l.text}
            </div>
          </div>
        ))}
      </div>
      <div className="relative w-full h-full min-w-[1px] min-h-[1px]">
        <div style={{ position: "relative", width: layout.w, height: layout.h }}>
          <svg
            className="absolute inset-0 pointer-events-none overflow-visible"
            width={layout.w}
            height={layout.h}
            style={{ zIndex: 0 }}
          >
            <defs>
              <marker id="workflow-arrow-exec" markerWidth="14" markerHeight="14" refX="12" refY="3.5" orient="auto" viewBox="0 0 12 7">
                <path d="M0,0 L12,3.5 L0,7 Z" fill="#ffffff" stroke="#1a1a1a" strokeWidth="0.4" />
              </marker>
            </defs>

            {edges.map((edge) => {
              const source = nodes.find((n) => n.id === edge.source)
              const target = nodes.find((n) => n.id === edge.target)
              if (!source || !target) return null

              const d = computeStraightEdgePathForEdge(
                { ...source, position: { x: source.position.x + layout.originX, y: source.position.y + layout.originY } } as any,
                { ...target, position: { x: target.position.x + layout.originX, y: target.position.y + layout.originY } } as any,
                edge as any
              )

              return (
                <g key={edge.id}>
                  <path d={d} fill="none" stroke="rgba(0,0,0,0.5)" strokeWidth={5} strokeLinecap="round" />
                  <path d={d} fill="none" stroke="#ffffff" strokeWidth={2.5} strokeLinecap="round" markerEnd="url(#workflow-arrow-exec)" />
                </g>
              )
            })}
          </svg>

          {nodes.map((node) => {
            const def = getNodeById(String((node.data as any)?.nodeKind ?? ""), customNodes)
            const kind = def?.kind ?? "custom"
            const Icon = typeof (def as any)?.icon === "function" ? (def as any).icon : Box
            const w = getNodeWidth(node)
            const h = getNodeHeight(node)

            const status = nodeStatusById[node.id] ?? "skipped"
            const outline =
              status === "success"
                ? "outline outline-2 outline-emerald-400/80"
                : status === "failed"
                  ? "outline outline-2 outline-red-400/80"
                  : status === "running"
                    ? "outline outline-2 outline-amber-400/80"
                    : "outline outline-1 outline-border"

            const kindStyle = String(kind).startsWith("cloud:")
              ? "border-emerald-500/40 bg-emerald-500/10"
              : String(kind).startsWith("data:")
                ? "border-amber-500/40 bg-amber-500/10"
                : String(kind).startsWith("app:")
                  ? "border-blue-500/40 bg-blue-500/10"
                  : kind === "security"
                    ? "border-rose-500/40 bg-rose-500/10"
                    : kind === "observability"
                      ? "border-violet-500/40 bg-violet-500/10"
                      : kind === "devops"
                        ? "border-cyan-500/40 bg-cyan-500/10"
                        : "border-neutral-500/30 bg-neutral-500/5"

            return (
              <div
                key={node.id}
                className={cn("absolute z-[2]", outline, "rounded-xl")}
                style={{
                  left: node.position.x + layout.originX,
                  top: node.position.y + layout.originY,
                  width: w,
                  height: h,
                  boxSizing: "border-box",
                }}
              >
                <WorkflowNodeShape
                  node={node}
                  selected={false}
                  isArrowSource={false}
                  hovered={false}
                  onMouseDown={() => {}}
                  onClick={() => {}}
                >
                  <div className="flex items-start gap-2 min-h-0">
                    <div className={cn("w-7 h-7 shrink-0 rounded-md flex items-center justify-center", kindStyle)}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold leading-tight truncate">{String((node.data as any)?.label ?? "Node")}</p>
                      <p className="text-xs text-muted-foreground capitalize mt-1">{kind}</p>
                    </div>
                  </div>
                </WorkflowNodeShape>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

