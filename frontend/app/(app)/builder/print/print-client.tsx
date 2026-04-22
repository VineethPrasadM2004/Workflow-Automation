"use client"

import { useEffect, useMemo } from "react"
import type { WorkflowNode } from "@/lib/workflow-graph/types"
import { getNodeHeight, getNodeWidth, normalizeWorkflowNode } from "@/lib/workflow-graph/types"
import { computeBezierEdgePath } from "@/lib/workflow-graph/geometry/edges"
import { WorkflowNodeShape } from "@/components/workflow/nodes/WorkflowNodeShape"

type EdgeLike = { id?: string; source: string; target: string; label?: string; sourceHandle?: string; targetHandle?: string }

function asWorkflowNode(n: any): WorkflowNode {
  return normalizeWorkflowNode({
    id: String(n?.id ?? ""),
    type: String(n?.type ?? "custom"),
    position: { x: Number(n?.position?.x ?? 0), y: Number(n?.position?.y ?? 0) },
    shape: (n?.shape as any) ?? (n?.data?.shape as any) ?? "rectangle",
    width: typeof n?.width === "number" ? n.width : undefined,
    height: typeof n?.height === "number" ? n.height : undefined,
    data: (n?.data && typeof n.data === "object") ? n.data : { label: String(n?.data?.label ?? n?.label ?? "") },
  } as any)
}

export function BuilderPrintClient(props: { nodes: unknown[]; edges: unknown[] }) {
  const normalizedNodes = useMemo(() => (props.nodes ?? []).map((n) => asWorkflowNode(n)), [props.nodes])
  const normalizedEdges = useMemo(() => (props.edges ?? []) as any as EdgeLike[], [props.edges])

  const content = useMemo(() => {
    const minW = 960
    const minH = 720
    let maxX = minW
    let maxY = minH
    const pad = 120
    for (const n of normalizedNodes) {
      maxX = Math.max(maxX, (n.position?.x ?? 0) + getNodeWidth(n) + pad)
      maxY = Math.max(maxY, (n.position?.y ?? 0) + getNodeHeight(n) + pad)
    }
    return { width: maxX, height: maxY }
  }, [normalizedNodes])

  useEffect(() => {
    ;(window as any).__PRINT_READY__ = false
    ;(window as any).__PRINT_SIZE__ = { width: content.width, height: content.height }
    const raf1 = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        ;(window as any).__PRINT_READY__ = true
      })
    })
    return () => cancelAnimationFrame(raf1)
  }, [content.width, content.height])

  return (
    <div className="bg-white text-black min-h-screen">
      <div
        id="print-root"
        className="relative overflow-hidden"
        style={{ width: content.width, height: content.height }}
      >
        <svg className="absolute inset-0 pointer-events-none" width={content.width} height={content.height}>
          <defs>
            <marker
              id="workflow-arrow-print"
              markerUnits="userSpaceOnUse"
              markerWidth="14"
              markerHeight="14"
              refX="12"
              refY="3.5"
              orient="auto"
              viewBox="0 0 12 7"
            >
              <path d="M0,0 L12,3.5 L0,7 Z" fill="#111111" />
            </marker>
          </defs>
          {normalizedEdges.map((e, idx) => {
            const s = normalizedNodes.find((n) => n.id === e.source)
            const t = normalizedNodes.find((n) => n.id === e.target)
            if (!s || !t) return null
            const d = computeBezierEdgePath(s, t, 0.12)
            return (
              <path
                key={String(e.id ?? idx)}
                d={d}
                fill="none"
                stroke="#111111"
                strokeWidth={2}
                strokeLinecap="round"
                markerEnd="url(#workflow-arrow-print)"
              />
            )
          })}
        </svg>

        {normalizedNodes.map((n) => {
          const label =
            typeof (n.data as any)?.label === "string"
              ? String((n.data as any).label)
              : typeof (n.data as any)?.nodeKind === "string"
                ? String((n.data as any).nodeKind)
                : ""
          return (
            <div
              key={n.id}
              className="absolute z-[1]"
              style={{ left: n.position.x, top: n.position.y }}
            >
              <WorkflowNodeShape
                node={n}
                selected={false}
                isArrowSource={false}
                hovered={false}
                onMouseDown={() => {}}
                onClick={() => {}}
              >
                <div className="w-full h-full flex flex-col justify-center">
                  <div className="text-sm font-semibold leading-tight">{label}</div>
                </div>
              </WorkflowNodeShape>
            </div>
          )
        })}
      </div>
    </div>
  )
}

