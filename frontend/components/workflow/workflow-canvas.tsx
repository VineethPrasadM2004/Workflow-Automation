"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { Edge, Node } from "@xyflow/react"
import { Box, Minus, Plus, LocateFixed, PanelLeft, SlidersHorizontal, Link2 } from "lucide-react"
import { NodeLibrary } from "./node-library"
import { NodeConfigPanel } from "./node-config-panel"
import { EdgeConfigPanel } from "./edge-config-panel"
import { createNodeFromDefinition, getNodeById } from "../../lib/node-registry"
import { isUmlLikeDiagramType, useBuilderStore } from "@/stores/builder-store"
import { useCustomNodes } from "@/lib/custom-nodes-context"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer"
import { useSaveDraft } from "@/hooks/use-workflow-api"
import {
  type WorkflowNode,
  type NodeShape,
  DEFAULT_NODE_WIDTH,
  DEFAULT_NODE_HEIGHT,
  normalizeWorkflowNode,
  pickHandlesBetweenNodes,
  refreshEdgesHandles,
  computeStraightEdgePathForEdge,
  computeOrthogonalEdgePathForEdge,
  computeOrthogonalEdgePolylineForEdge,
  insetOrthogonalPolylineEndpoints,
  snapToGrid,
  SNAP_GRID,
  getNodeWidth,
  getNodeHeight,
  getEdgeUmlData,
  type HandleId,
  type UmlRelationType,
} from "@/lib/workflow-graph"
import { WorkflowNodeShape } from "./nodes/WorkflowNodeShape"
import { TechIcon } from "./tech-icon"
import { getTechIconSlug } from "@/lib/tech-icons"

interface WorkflowCanvasProps {
  className?: string
  onFocusNode?: (nodeId: string) => void
}

const MIN_CANVAS_HEIGHT = 560
// Keep a wide baseline so users can always scroll horizontally/pan.
const DEFAULT_CANVAS_CONTENT_W = 2200
// Give extra vertical space so users can scroll and build longer workflows.
const DEFAULT_CANVAS_CONTENT_H = 1400
const MIN_ZOOM = 0.25
const MAX_ZOOM = 2.5

function generateNodeId() {
  return `node-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function WorkflowCanvas({ className, onFocusNode }: WorkflowCanvasProps) {
  const canvasRef = useRef<HTMLDivElement>(null)
  const customNodes = useCustomNodes()
  const [arrowLinkActive, setArrowLinkActive] = useState(false)
  const [linkAnchor, setLinkAnchor] = useState<{ nodeId: string; sourceHandle?: HandleId } | null>(null)
  const [hoverNodeId, setHoverNodeId] = useState<string | null>(null)
  const [spacePressed, setSpacePressed] = useState(false)
  const [viewport, setViewport] = useState({ x: 0, y: 0, scale: 1 })
  const [isPanning, setIsPanning] = useState(false)
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [propsOpen, setPropsOpen] = useState(false)
  const showDesktopLibrary = useBuilderStore((s) => s.showNodeLibrary)
  const setShowDesktopLibrary = useBuilderStore((s) => s.setShowNodeLibrary)

  const nodes = useBuilderStore((s) => s.nodes)
  const edges = useBuilderStore((s) => s.edges)
  const setNodes = useBuilderStore((s) => s.setNodes)
  const setEdges = useBuilderStore((s) => s.setEdges)
  const workflowId = useBuilderStore((s) => s.workflow?.id ?? null)
  const diagramType = useBuilderStore((s) => s.workflow?.diagramType ?? "architecture_system")
  const isUmlLike = isUmlLikeDiagramType(diagramType)
  const selectedNodeId = useBuilderStore((s) => s.selectedNodeId)
  const setSelectedNodeId = useBuilderStore((s) => s.setSelectedNodeId)
  const selectedEdgeId = useBuilderStore((s) => s.selectedEdgeId)
  const setSelectedEdgeId = useBuilderStore((s) => s.setSelectedEdgeId)
  const umlRelationTool = useBuilderStore((s) => s.umlRelationTool)
  const undo = useBuilderStore((s) => s.undo)
  const redo = useBuilderStore((s) => s.redo)
  const copy = useBuilderStore((s) => s.copy)
  const paste = useBuilderStore((s) => s.paste)
  const canPaste = useBuilderStore((s) => s.canPaste)

  const pushHistory = useBuilderStore((s) => s.pushHistory)
  const markSaved = useBuilderStore((s) => s.markSaved)
  const saveDraft = useSaveDraft(workflowId)
  const centerNonce = useBuilderStore((s) => s.canvasCenterNonce)
  const historyDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const scheduleHistoryPush = useCallback(
    (nextNodes: Node[], nextEdges?: Edge[]) => {
      if (historyDebounceRef.current) clearTimeout(historyDebounceRef.current)
      historyDebounceRef.current = setTimeout(() => {
        const state = useBuilderStore.getState()
        pushHistory(nextNodes, nextEdges ?? state.edges)
      }, 350)
    },
    [pushHistory]
  )

  useEffect(() => {
    return () => {
      if (historyDebounceRef.current) clearTimeout(historyDebounceRef.current)
    }
  }, [])

  useEffect(() => {
    // Persist the desktop library preference; mobile always uses the sheet overlay.
    try {
      const v = window.localStorage.getItem("flowops.builder.showNodeLibrary")
      if (v === "1") setShowDesktopLibrary(true)
      if (v === "0") setShowDesktopLibrary(false)
    } catch {
      // ignore
    }
  }, [setShowDesktopLibrary])

  useEffect(() => {
    try {
      window.localStorage.setItem("flowops.builder.showNodeLibrary", showDesktopLibrary ? "1" : "0")
    } catch {
      // ignore
    }
  }, [showDesktopLibrary, setShowDesktopLibrary])

  const normalizedNodes = useMemo(() => nodes.map((n) => normalizeWorkflowNode(n)), [nodes])

  const obstacleRects = useMemo(() => {
    return normalizedNodes.map((n) => ({
      id: n.id,
      x: n.position?.x ?? 0,
      y: n.position?.y ?? 0,
      w: getNodeWidth(n),
      h: getNodeHeight(n),
    }))
  }, [normalizedNodes])

  const edgeGeoms = useMemo(() => {
    // Assign multiple handle attachment points per node side so edges don't stack on one pixel.
    const nodeById = new Map<string, WorkflowNode>()
    for (const n of normalizedNodes as any[]) nodeById.set(n.id, n as WorkflowNode)

    const centerOf = (id: string) => {
      const n = nodeById.get(id)
      if (!n) return { x: 0, y: 0 }
      return { x: (n.position?.x ?? 0) + getNodeWidth(n) / 2, y: (n.position?.y ?? 0) + getNodeHeight(n) / 2 }
    }

    const baseHandleFor = (sourceId: string, targetId: string) => {
      const s = nodeById.get(sourceId)
      const t = nodeById.get(targetId)
      if (!s || !t) return { sourceHandle: "out-right", targetHandle: "in-left" }
      return pickHandlesBetweenNodes(s, t)
    }

    const srcGroups = new Map<string, Array<{ edgeId: string; other: string }>>()
    const tgtGroups = new Map<string, Array<{ edgeId: string; other: string }>>()
    const baseByEdge = new Map<string, { sh: string; th: string }>()
    for (const e of edges) {
      const auto = baseHandleFor(e.source, e.target)
      const sh0 =
        typeof (e as any).sourceHandle === "string" && String((e as any).sourceHandle).trim()
          ? String((e as any).sourceHandle)
          : auto.sourceHandle
      const th0 =
        typeof (e as any).targetHandle === "string" && String((e as any).targetHandle).trim()
          ? String((e as any).targetHandle)
          : auto.targetHandle
      baseByEdge.set(e.id, { sh: sh0, th: th0 })
      const sideKey = (h: string) => (h.includes("@") ? (h.split("@")[0] as string) : h)
      const sk = `${e.source}|${sideKey(sh0)}`
      const tk = `${e.target}|${sideKey(th0)}`
      if (!srcGroups.has(sk)) srcGroups.set(sk, [])
      if (!tgtGroups.has(tk)) tgtGroups.set(tk, [])
      srcGroups.get(sk)!.push({ edgeId: e.id, other: e.target })
      tgtGroups.get(tk)!.push({ edgeId: e.id, other: e.source })
    }

    const handleByEdgeId = new Map<string, { sh: string; th: string }>()
    const assignGroup = (
      groups: Map<string, Array<{ edgeId: string; other: string }>>,
      kind: "source" | "target"
    ) => {
      for (const [k, arr] of groups.entries()) {
        const [, base] = k.split("|")
        // Sort by other-node position along the attachment side's axis to reduce crossings.
        const axis = base === "in-top" || base === "out-bottom" ? "x" : "y"
        arr.sort((a, b) => (centerOf(a.other)[axis as "x" | "y"] - centerOf(b.other)[axis as "x" | "y"]))
        const total = arr.length
        for (let i = 0; i < arr.length; i++) {
          const item = arr[i]!
          const packed = total > 1 ? `${base}@${i}/${total}` : base
          const prev = handleByEdgeId.get(item.edgeId) ?? { sh: baseByEdge.get(item.edgeId)?.sh ?? "out-right", th: baseByEdge.get(item.edgeId)?.th ?? "in-left" }
          handleByEdgeId.set(item.edgeId, kind === "source" ? { ...prev, sh: packed } : { ...prev, th: packed })
        }
      }
    }
    assignGroup(srcGroups, "source")
    assignGroup(tgtGroups, "target")

    // Spread edges into "lanes" so fan-out / fan-in don't stack.
    // Use both source fan-out index and target fan-in index to compute a stable lane shift.
    const outCounts = new Map<string, number>()
    const inCounts = new Map<string, number>()
    const dirCounts = new Map<string, number>() // source->target
    for (const e of edges) {
      outCounts.set(e.source, (outCounts.get(e.source) ?? 0) + 1)
      inCounts.set(e.target, (inCounts.get(e.target) ?? 0) + 1)
      const dk = `${e.source}->${e.target}`
      dirCounts.set(dk, (dirCounts.get(dk) ?? 0) + 1)
    }
    const outSeen = new Map<string, number>()
    const inSeen = new Map<string, number>()
    const dirSeen = new Map<string, number>()
    const laneByEdgeId = new Map<string, number>()
    for (const e of edges) {
      const oi = outSeen.get(e.source) ?? 0
      outSeen.set(e.source, oi + 1)
      const ii = inSeen.get(e.target) ?? 0
      inSeen.set(e.target, ii + 1)
      const outN = outCounts.get(e.source) ?? 1
      const inN = inCounts.get(e.target) ?? 1
      // Centered indices around 0.
      const outC = oi - (outN - 1) / 2
      const inC = ii - (inN - 1) / 2
      // Combine; round to integer lane steps.
      let lane = Math.round(outC - inC)
      // If we have a bi-directional pair (A->B and B->A), separate them into different lanes
      // so they don't overlap and appear like one double-direction edge.
      const hasReverse = (dirCounts.get(`${e.target}->${e.source}`) ?? 0) > 0
      if (hasReverse) {
        lane += String(e.source) < String(e.target) ? 1 : -1
      }
      // Multiple edges in the same direction between the same nodes: spread a bit more.
      const dk = `${e.source}->${e.target}`
      const di = dirSeen.get(dk) ?? 0
      dirSeen.set(dk, di + 1)
      if ((dirCounts.get(dk) ?? 0) > 1) lane += di - ((dirCounts.get(dk)! - 1) / 2)
      laneByEdgeId.set(e.id, Math.round(lane))
    }

    const byId = new Map<
      string,
      { d: string; points: Array<{ x: number; y: number }>; lane: number; label?: string }
    >()
    for (const edge of edges) {
      const source = normalizedNodes.find((n) => n.id === edge.source)
      const target = normalizedNodes.find((n) => n.id === edge.target)
      if (!source || !target) continue
      const label =
        (typeof (edge as any)?.data?.label === "string" ? String((edge as any).data.label) : null) ??
        (typeof (edge as any)?.label === "string" ? String((edge as any).label) : null) ??
        undefined

      const lane = laneByEdgeId.get(edge.id) ?? 0
      const obstacles = obstacleRects.filter((r) => r.id !== edge.source && r.id !== edge.target)
      const handles = handleByEdgeId.get(edge.id)
      // Class diagrams use tall nodes; give routing more clearance so edges do not cut through boxes.
      const edgePad = isUmlLike ? 84 : 34
      const edgeStep = isUmlLike ? 112 : 68
      let points = computeOrthogonalEdgePolylineForEdge(
        source as any,
        target as any,
        { sourceHandle: handles?.sh ?? (edge as any).sourceHandle, targetHandle: handles?.th ?? (edge as any).targetHandle } as any,
        obstacles,
        {
        pad: edgePad,
        step: edgeStep,
        lane,
        }
      )
      if (isUmlLike && points.length >= 2) {
        points = insetOrthogonalPolylineEndpoints(points, 12, 22)
      }
      const d =
        points.length >= 2
          ? `M ${points[0]!.x} ${points[0]!.y} ` + points.slice(1).map((p) => `L ${p.x} ${p.y}`).join(" ")
          : computeStraightEdgePathForEdge(
              source as any,
              target as any,
              { sourceHandle: handles?.sh ?? (edge as any).sourceHandle, targetHandle: handles?.th ?? (edge as any).targetHandle } as any
            )
      byId.set(edge.id, { d, points, lane, label })
    }
    return byId
  }, [edges, normalizedNodes, obstacleRects, isUmlLike])

  const edgeLabels = useMemo(() => {
    const out: Array<{ id: string; text: string; left: number; top: number }> = []
    const scale = viewport.scale
    const baseOffPx = isUmlLike ? 30 : 20
    const cellCounts = new Map<string, number>()
    for (const edge of edges) {
      const g = edgeGeoms.get(edge.id)
      const rawLabel = g?.label
      if (!g || !rawLabel) continue
      const uml = isUmlLike ? getEdgeUmlData(edge as any) : null
      let label = rawLabel
      if (uml) {
        const sm = uml.sourceMultiplicity?.trim()
        const tm = uml.targetMultiplicity?.trim()
        const card = sm || tm ? ` · ${sm ?? "?"}→${tm ?? "?"}` : ""
        const rt = uml.relationType && uml.relationType !== "association" ? ` · ${uml.relationType}` : ""
        label = `${rawLabel}${card}${rt}`
      }

      // Pick the longest segment for label placement (more stable, less overlap).
      let bestI = 0
      let bestLen = -1
      for (let i = 0; i < g.points.length - 1; i++) {
        const a = g.points[i]!
        const b = g.points[i + 1]!
        const l = Math.hypot(b.x - a.x, b.y - a.y)
        if (l > bestLen) {
          bestLen = l
          bestI = i
        }
      }
      const a = g.points[bestI]!
      const b = g.points[bestI + 1]!
      const dx = b.x - a.x
      const dy = b.y - a.y
      const len = Math.hypot(dx, dy) || 1
      const nx = -dy / len
      const ny = dx / len

      // Add an additional "label lane" based on spatial cell so nearby edges don't stack labels.
      const cellX = Math.round(((a.x + b.x) / 2) / 90)
      const cellY = Math.round(((a.y + b.y) / 2) / 70)
      const cellKey = `${cellX},${cellY}`
      const cellIdx = cellCounts.get(cellKey) ?? 0
      cellCounts.set(cellKey, cellIdx + 1)

      const laneOffPx = baseOffPx + (g.lane % 5) * 14 + (cellIdx % 5) * 14
      const worldOff = laneOffPx / Math.max(0.25, scale)
      const mx = (a.x + b.x) / 2 + nx * worldOff
      const my = (a.y + b.y) / 2 + ny * worldOff
      // world -> canvas content coordinates (overlay is inside the scrollable content)
      // world -> screen (relative to scroll container content box)
      const el = canvasRef.current
      const sl = el?.scrollLeft ?? 0
      const st = el?.scrollTop ?? 0
      const left = mx * scale + viewport.x - sl
      const top = my * scale + viewport.y - st
      out.push({ id: edge.id, text: label, left, top })
    }
    return out
  }, [edges, edgeGeoms, viewport.scale, viewport.x, viewport.y, isUmlLike])

  const edgeEndLabels = useMemo(() => {
    const out: Array<{ id: string; text: string; left: number; top: number }> = []
    const scale = viewport.scale
    const el = canvasRef.current
    const sl = el?.scrollLeft ?? 0
    const st = el?.scrollTop ?? 0
    const offPx = isUmlLike ? 24 : 18

    for (const edge of edges) {
      const uml = getEdgeUmlData(edge as any)
      if (!uml) continue
      const g = edgeGeoms.get(edge.id)
      if (!g || g.points.length < 2) continue
      const a0 = g.points[0]!
      const a1 = g.points[1]!
      const b0 = g.points[g.points.length - 2]!
      const b1 = g.points[g.points.length - 1]!

      const place = (p: { x: number; y: number }, q: { x: number; y: number }, text: string, keySuffix: string) => {
        const dx = q.x - p.x
        const dy = q.y - p.y
        const len = Math.hypot(dx, dy) || 1
        const nx = -dy / len
        const ny = dx / len
        const worldOff = offPx / Math.max(0.25, scale)
        const mx = p.x + nx * worldOff
        const my = p.y + ny * worldOff
        out.push({
          id: `${edge.id}-${keySuffix}`,
          text,
          left: mx * scale + viewport.x - sl,
          top: my * scale + viewport.y - st,
        })
      }

      if (uml.sourceMultiplicity) place(a0, a1, uml.sourceMultiplicity, "m-src")
      if (uml.targetMultiplicity) place(b1, b0, uml.targetMultiplicity, "m-tgt")
    }

    return out
  }, [edges, edgeGeoms, viewport.scale, viewport.x, viewport.y, isUmlLike])

  const getContentPoint = useCallback((clientX: number, clientY: number) => {
    const el = canvasRef.current
    if (!el) return { x: 0, y: 0 }
    const r = el.getBoundingClientRect()
    const mx = clientX - r.left + el.scrollLeft
    const my = clientY - r.top + el.scrollTop
    return {
      x: (mx - viewport.x) / viewport.scale,
      y: (my - viewport.y) / viewport.scale,
    }
  }, [viewport.scale, viewport.x, viewport.y])

  const canvasContentSize = useMemo(() => {
    const pad = 160
    let maxX = DEFAULT_CANVAS_CONTENT_W
    let maxY = DEFAULT_CANVAS_CONTENT_H
    for (const n of normalizedNodes) {
      const px = n.position?.x ?? 0
      const py = n.position?.y ?? 0
      const w = getNodeWidth(n)
      const h = getNodeHeight(n)
      maxX = Math.max(maxX, px + w + pad)
      maxY = Math.max(maxY, py + h + pad)
    }
    return {
      width: maxX,
      height: Math.max(maxY, MIN_CANVAS_HEIGHT),
    }
  }, [normalizedNodes])

  const nodeBounds = useMemo(() => {
    if (normalizedNodes.length === 0) return null
    let minX = Number.POSITIVE_INFINITY
    let minY = Number.POSITIVE_INFINITY
    let maxX = Number.NEGATIVE_INFINITY
    let maxY = Number.NEGATIVE_INFINITY
    for (const n of normalizedNodes) {
      const x = n.position?.x ?? 0
      const y = n.position?.y ?? 0
      const w = getNodeWidth(n)
      const h = getNodeHeight(n)
      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x + w)
      maxY = Math.max(maxY, y + h)
    }
    if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) return null
    return { minX, minY, maxX, maxY }
  }, [normalizedNodes])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === " ") setSpacePressed(true)
      if (e.key === "Escape") {
        setLinkAnchor(null)
        setSelectedNodeId(null)
        return
      }
      if (e.ctrlKey || e.metaKey) {
        switch (e.key) {
          case "z":
            e.preventDefault()
            e.shiftKey ? redo() : undo()
            break
          case "y":
            e.preventDefault()
            redo()
            break
          case "c":
            if (!(e.target as HTMLElement)?.closest?.("input, textarea")) copy()
            break
          case "v":
            e.preventDefault()
            if (!(e.target as HTMLElement)?.closest?.("input, textarea") && canPaste()) paste()
            break
        }
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === " ") setSpacePressed(false)
    }
    window.addEventListener("keyup", handleKeyUp)
    return () => {
      window.removeEventListener("keydown", handleKeyDown)
      window.removeEventListener("keyup", handleKeyUp)
    }
  }, [undo, redo, copy, paste, canPaste, setSelectedNodeId])

  const selectedNode = useMemo(
    () => (selectedNodeId ? normalizedNodes.find((n) => n.id === selectedNodeId) ?? null : null),
    [normalizedNodes, selectedNodeId]
  )

  const selectedEdge = useMemo(
    () => (selectedEdgeId ? (edges.find((e) => e.id === selectedEdgeId) as any) ?? null : null),
    [edges, selectedEdgeId]
  )

  useEffect(() => {
    if (!selectedNodeId && !selectedEdgeId) return
    if (typeof window === "undefined") return
    // Only treat as "wide desktop" when we can fit 3 panes (library + canvas + properties)
    const desktop = window.matchMedia?.("(min-width: 1024px)")?.matches ?? true
    if (!desktop) setPropsOpen(true)
  }, [selectedNodeId, selectedEdgeId])

  const handleArrowToolChange = useCallback((active: boolean) => {
    setArrowLinkActive(active)
    if (!active) setLinkAnchor(null)
  }, [])

  const handlePaneClick = useCallback(() => {
    setSelectedNodeId(null)
    setSelectedEdgeId(null)
    setLinkAnchor(null)
  }, [setSelectedNodeId, setSelectedEdgeId])

  const onDragOver = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.dataTransfer.dropEffect = "move"
  }, [])

  const onDrop = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      event.preventDefault()
      const data = event.dataTransfer.getData("application/reactflow")
      if (!data) return

      const parsed = JSON.parse(data) as { nodeKind?: string; type?: string; label?: string }
      const nodeKind = parsed.nodeKind
      const def = nodeKind ? getNodeById(nodeKind, customNodes) : null

      if (!def) return

      const p = getContentPoint(event.clientX, event.clientY)
      const position = {
        x: Math.max(16, p.x - DEFAULT_NODE_WIDTH / 2),
        y: Math.max(16, p.y - DEFAULT_NODE_HEIGHT / 2),
      }

      const newNode = createNodeFromDefinition(def, position, generateNodeId())

      setNodes((nds) => {
        const next = [...nds, newNode as Node]
        pushHistory(next, useBuilderStore.getState().edges)
        return next
      })
    },
    [setNodes, pushHistory, customNodes, getContentPoint]
  )

  // NOTE: React attaches wheel listeners as passive in many setups,
  // so calling preventDefault in onWheel can trigger a warning.
  // We register a native wheel listener with { passive: false } below.
  const handleWheelNative = useCallback((e: WheelEvent) => {
    e.preventDefault()
    const el = canvasRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const mx = e.clientX - r.left + el.scrollLeft
    const my = e.clientY - r.top + el.scrollTop
    setViewport((v) => {
      const factor = Math.exp(-e.deltaY * 0.0015)
      const nextScale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.scale * factor))
      if (nextScale === v.scale) return v
      const k = nextScale / v.scale
      return {
        scale: nextScale,
        x: mx - (mx - v.x) * k,
        y: my - (my - v.y) * k,
      }
    })
  }, [])

  useEffect(() => {
    const el = canvasRef.current
    if (!el) return
    el.addEventListener("wheel", handleWheelNative, { passive: false })
    return () => {
      el.removeEventListener("wheel", handleWheelNative as EventListener)
    }
  }, [handleWheelNative])

  const startPan = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      // Make the whole diagram feel like a movable "container":
      // - Middle mouse OR Space+Left still works
      // - Left-drag anywhere that is NOT a node/control also pans (important when zoomed in,
      //   because most pixels are inside child layers rather than the scroll container itself).
      const isMiddle = e.button === 1
      const isSpaceLeft = spacePressed && e.button === 0
      const targetEl = e.target as HTMLElement | null
      const inNode = Boolean(targetEl?.closest?.("[data-workflow-node]"))
      const inUiControl = Boolean(targetEl?.closest?.("button, a, input, textarea, [role='button'], [data-no-pan]"))
      const isPlainLeftPan = e.button === 0 && !spacePressed && !inNode && !inUiControl
      if (!isMiddle && !isSpaceLeft && !isPlainLeftPan) return

      e.preventDefault()
      e.stopPropagation()
      const startX = e.clientX
      const startY = e.clientY
      const start = viewport
      setIsPanning(true)

      const onMove = (ev: MouseEvent) => {
        const dx = ev.clientX - startX
        const dy = ev.clientY - startY
        setViewport({ ...start, x: start.x + dx, y: start.y + dy })
      }
      const onUp = () => {
        document.removeEventListener("mousemove", onMove)
        document.removeEventListener("mouseup", onUp)
        setIsPanning(false)
      }
      document.addEventListener("mousemove", onMove)
      document.addEventListener("mouseup", onUp)
    },
    [spacePressed, viewport]
  )

  const zoomBy = useCallback((factor: number) => {
    const el = canvasRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const cx = r.width / 2 + el.scrollLeft
    const cy = r.height / 2 + el.scrollTop
    setViewport((v) => {
      const nextScale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.scale * factor))
      if (nextScale === v.scale) return v
      const k = nextScale / v.scale
      return {
        scale: nextScale,
        x: cx - (cx - v.x) * k,
        y: cy - (cy - v.y) * k,
      }
    })
  }, [])

  const centerToContent = useCallback(() => {
    const el = canvasRef.current
    if (!el) return
    const r = el.getBoundingClientRect()

    // Prefer fitting actual nodes; otherwise fit the default canvas content.
    const bounds =
      nodeBounds ?? { minX: 0, minY: 0, maxX: canvasContentSize.width, maxY: canvasContentSize.height }
    const bw = Math.max(1, bounds.maxX - bounds.minX)
    const bh = Math.max(1, bounds.maxY - bounds.minY)
    const pad = 64
    const fitScale = Math.min(1, (r.width - pad * 2) / bw, (r.height - pad * 2) / bh)

    // Normalize scroll so centering is deterministic.
    el.scrollLeft = 0
    el.scrollTop = 0

    setViewport((v) => {
      const nextScale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, fitScale || v.scale))
      const cx = (bounds.minX + bounds.maxX) / 2
      const cy = (bounds.minY + bounds.maxY) / 2
      return {
        ...v,
        scale: nextScale,
        x: r.width / 2 - cx * nextScale,
        y: r.height / 2 - cy * nextScale,
      }
    })
  }, [canvasContentSize.height, canvasContentSize.width, nodeBounds])

  // Allow other parts of the app (e.g. AI generation) to request centering.
  useEffect(() => {
    if (centerNonce <= 0) return
    centerToContent()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [centerNonce])

  const startNodeDrag = useCallback(
    (event: React.MouseEvent<HTMLDivElement>, node: WorkflowNode) => {
      event.stopPropagation()
      setSelectedNodeId(node.id)
      onFocusNode?.(node.id)
      const p = getContentPoint(event.clientX, event.clientY)
      const offsetX = p.x - node.position.x
      const offsetY = p.y - node.position.y
      const id = node.id
      let moved = false
      const onMove = (ev: MouseEvent) => {
        const pt = getContentPoint(ev.clientX, ev.clientY)
        moved = true
        setNodes((prev) =>
          prev.map((n) =>
            n.id === id
              ? {
                  ...n,
                  position: {
                    x: Math.max(8, pt.x - offsetX),
                    y: Math.max(8, pt.y - offsetY),
                  },
                }
              : n
          )
        )
      }
      const onUp = () => {
        document.removeEventListener("mousemove", onMove)
        document.removeEventListener("mouseup", onUp)
        if (!moved) return
        const state = useBuilderStore.getState()
        const n = state.nodes.map((node) =>
          node.id === id
            ? {
                ...node,
                position: {
                  x: snapToGrid(Math.max(8, node.position.x), SNAP_GRID),
                  y: snapToGrid(Math.max(8, node.position.y), SNAP_GRID),
                },
              }
            : node
        )
        const refreshed = refreshEdgesHandles(n as WorkflowNode[], state.edges)
        // Single store update avoids a render where nodes moved but edges were still mid-update.
        useBuilderStore.setState({ nodes: n, edges: refreshed, hasUnsavedChanges: true })
        pushHistory(n, refreshed)
      }
      document.addEventListener("mousemove", onMove)
      document.addEventListener("mouseup", onUp)
    },
    [onFocusNode, setSelectedNodeId, getContentPoint, setNodes, pushHistory]
  )

  const onArrowNodeClick = useCallback(
    (nodeId: string, clickedHandle?: HandleId) => {
      if (!arrowLinkActive) return
      if (!linkAnchor) {
        setLinkAnchor({ nodeId, sourceHandle: clickedHandle })
        setSelectedNodeId(nodeId)
        onFocusNode?.(nodeId)
        return
      }
      if (linkAnchor.nodeId === nodeId) {
        setLinkAnchor(null)
        return
      }
      const sourceNode = normalizedNodes.find((n) => n.id === linkAnchor.nodeId)
      const targetNode = normalizedNodes.find((n) => n.id === nodeId)
      if (!sourceNode || !targetNode) {
        setLinkAnchor(null)
        return
      }
      const auto = pickHandlesBetweenNodes(sourceNode, targetNode)
      const sourceHandle = (linkAnchor.sourceHandle ?? auto.sourceHandle) as HandleId
      const targetHandle = (clickedHandle ?? auto.targetHandle) as HandleId
      const duplicate = edges.some((e) => e.source === linkAnchor.nodeId && e.target === nodeId)
      if (duplicate) {
        // Keep the current source selected so users can click another target.
        return
      }
      const newEdge: Edge = {
        id: `edge-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        source: linkAnchor.nodeId,
        target: nodeId,
        sourceHandle,
        targetHandle,
        ...(isUmlLike
          ? {
              data: {
                uml: {
                  relationType: umlRelationTool,
                  navigable: "none",
                },
              },
            }
          : {}),
      }
      const newEdges = [...edges, newEdge]
      pushHistory(nodes, newEdges)
      setEdges(newEdges)
      // Multi-target draw: keep the same source anchor active until user presses Esc
      // or clicks the source node again.
      setSelectedNodeId(nodeId)
      onFocusNode?.(nodeId)
    },
    [
      arrowLinkActive,
      linkAnchor,
      edges,
      nodes,
      normalizedNodes,
      pushHistory,
      setEdges,
      onFocusNode,
      setSelectedNodeId,
      isUmlLike,
      umlRelationTool,
    ]
  )

  const onAddNode = useCallback(
    (node: Node) => {
      setNodes((nds) => {
        const base = normalizeWorkflowNode(node)
        const newNode = { ...base, id: generateNodeId() } as Node
        const next = [...nds, newNode]
        pushHistory(next, useBuilderStore.getState().edges)
        return next
      })
    },
    [setNodes, pushHistory]
  )

  const onUpdateNode = useCallback(
    (id: string, data: Record<string, unknown>) => {
      setNodes((nds) => {
        const next = nds.map((n) => (n.id === id ? { ...n, data } : n))
        scheduleHistoryPush(next as Node[])
        return next
      })
    },
    [setNodes, scheduleHistoryPush]
  )

  const onPatchNode = useCallback(
    (id: string, patch: { shape?: NodeShape; width?: number; height?: number }) => {
      setNodes((nds) => {
        const next = nds.map((n) => {
          if (n.id !== id) return n
          const updated = { ...n, ...patch } as WorkflowNode
          if (patch.shape === "square" && patch.width != null) {
            updated.height = patch.width
          }
          return updated
        })
        scheduleHistoryPush(next as Node[])
        return next
      })
    },
    [setNodes, scheduleHistoryPush]
  )

  const onDeleteNode = useCallback(
    (id: string) => {
      const newNodesRaw = nodes.filter((n) => n.id !== id)
      const newNodesNormalized = newNodesRaw.map((n) => normalizeWorkflowNode(n))
      const newEdgesRaw = edges.filter((e) => e.source !== id && e.target !== id)
      const refreshedEdges = refreshEdgesHandles(newNodesNormalized as any, newEdgesRaw as any)

      pushHistory(newNodesNormalized as any, refreshedEdges as any)
      setNodes(newNodesNormalized as any)
      setEdges(refreshedEdges as any)
      setSelectedNodeId(null)

      // Persist delete immediately so the deletion survives a reload.
      if (!workflowId) return
      void saveDraft
        .mutateAsync({ nodes: newNodesNormalized as any, edges: refreshedEdges as any })
        .then(() => markSaved())
        .catch((e) => {
          console.error("Failed to persist delete node:", e)
        })
    },
    [nodes, edges, setNodes, setEdges, setSelectedNodeId, pushHistory, workflowId, saveDraft, markSaved]
  )

  const onDuplicateNode = useCallback(
    (id: string) => {
      const node = normalizedNodes.find((n) => n.id === id)
      if (!node) return
      const newNode: Node = {
        ...node,
        id: generateNodeId(),
        position: { x: node.position.x + 30, y: node.position.y + 30 },
        data: { ...node.data },
      }
      pushHistory([...nodes, newNode], edges)
      setNodes((nds) => nds.concat(newNode))
      setSelectedNodeId(newNode.id)
    },
    [nodes, edges, normalizedNodes, setNodes, setSelectedNodeId, pushHistory]
  )

  return (
    <div
      className={cn(
        "flex h-full min-h-0 flex-1 flex-col overflow-hidden lg:flex-row lg:items-stretch",
        className
      )}
    >
      {/* Canvas toolbar removed per builder-header controls; keep only zoom indicator on desktop */}
      <div className="hidden lg:flex items-center justify-end px-3 py-2 border-b border-border" data-no-pan="true">
        <div className="flex items-center gap-2">
          <div className="text-xs text-muted-foreground">{Math.round(viewport.scale * 100)}%</div>
        </div>
      </div>

      <Sheet open={libraryOpen} onOpenChange={setLibraryOpen}>
        <SheetContent side="left" className="p-0">
          <SheetHeader>
            <SheetTitle>Node Library</SheetTitle>
            <SheetDescription className="sr-only">Browse and add nodes to the canvas</SheetDescription>
          </SheetHeader>
          <div className="h-[calc(100vh-5rem)]">
            <NodeLibrary
              onAddNode={(n) => {
                onAddNode(n)
                setLibraryOpen(false)
              }}
              arrowLinkActive={arrowLinkActive}
              onArrowLinkActiveChange={handleArrowToolChange}
              diagramType={diagramType as any}
            />
          </div>
        </SheetContent>
      </Sheet>

      <Drawer open={propsOpen} onOpenChange={setPropsOpen} direction="right">
        <DrawerContent className="p-0">
          <DrawerHeader>
            <DrawerTitle>Properties</DrawerTitle>
          </DrawerHeader>
          <div className="h-[calc(100vh-6rem)] overflow-auto">
            {selectedEdge ? (
              <EdgeConfigPanel
                selectedEdge={selectedEdge as any}
                onClose={() => {
                  setSelectedEdgeId(null)
                  setPropsOpen(false)
                }}
                onUpdateEdge={(id, patch) => {
                  setEdges((prev) => prev.map((e) => (e.id === id ? ({ ...e, ...patch } as any) : e)))
                  scheduleHistoryPush(useBuilderStore.getState().nodes, useBuilderStore.getState().edges)
                }}
                onDeleteEdge={(id) => {
                  setEdges((prev) => prev.filter((e) => e.id !== id))
                  setSelectedEdgeId(null)
                  scheduleHistoryPush(useBuilderStore.getState().nodes, useBuilderStore.getState().edges)
                }}
              />
            ) : (
              <NodeConfigPanel
                selectedNode={selectedNode}
                onClose={() => {
                  setSelectedNodeId(null)
                  setPropsOpen(false)
                }}
                onUpdateNode={onUpdateNode}
                onPatchNode={onPatchNode}
                onDeleteNode={onDeleteNode}
                onDuplicateNode={onDuplicateNode}
              />
            )}
          </div>
        </DrawerContent>
      </Drawer>

      {/* Desktop library — toggleable to maximize canvas space */}
      {showDesktopLibrary ? (
        <div className="hidden h-full min-h-0 w-72 shrink-0 flex-col overflow-hidden border-r border-border bg-card lg:flex">
          <NodeLibrary
            className="border-0"
            onAddNode={onAddNode}
            arrowLinkActive={arrowLinkActive}
            onArrowLinkActiveChange={handleArrowToolChange}
            diagramType={diagramType as any}
          />
        </div>
      ) : null}

      <div
        ref={canvasRef}
        className={cn(
          "relative min-h-0 min-w-0 flex-1 overflow-auto bg-background overscroll-contain",
          arrowLinkActive && "cursor-crosshair",
          !arrowLinkActive && (isPanning ? "cursor-grabbing" : "cursor-grab")
        )}
        style={{ minHeight: MIN_CANVAS_HEIGHT }}
        onClick={handlePaneClick}
        onMouseDown={startPan}
        onDragOver={onDragOver}
        onDrop={onDrop}
      >
        {/* Screen-space edge labels: stable on zoom/pan/drag */}
        <div className="absolute inset-0 z-[60] pointer-events-none">
          {edgeLabels.map((l) => (
            <div
              key={l.id}
              className="absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: l.left, top: l.top }}
            >
              <div className="max-w-[min(320px,calc(100vw-6rem))] truncate whitespace-nowrap rounded-md border border-border bg-background/95 px-2 py-0.5 text-[11px] font-medium text-foreground shadow-sm">
                {l.text}
              </div>
            </div>
          ))}
          {edgeEndLabels.map((l) => (
            <div
              key={l.id}
              className="absolute -translate-x-1/2 -translate-y-1/2"
              style={{ left: l.left, top: l.top }}
            >
              <div className="max-w-[120px] truncate whitespace-nowrap rounded-md border border-border bg-background/95 px-1.5 py-0.5 text-[10px] font-semibold text-foreground shadow-sm">
                {l.text}
              </div>
            </div>
          ))}
        </div>
        <div className="absolute top-3 right-3 z-[20] flex flex-col gap-2 pointer-events-auto">
          <div className="flex flex-col rounded-lg border border-border bg-background/80 backdrop-blur-sm shadow-sm overflow-hidden">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="rounded-none"
              onClick={(e) => {
                e.stopPropagation()
                zoomBy(1.12)
              }}
              title="Zoom in"
            >
              <Plus className="w-4 h-4" />
            </Button>
            <div className="h-px bg-border" />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="rounded-none"
              onClick={(e) => {
                e.stopPropagation()
                zoomBy(1 / 1.12)
              }}
              title="Zoom out"
            >
              <Minus className="w-4 h-4" />
            </Button>
            <div className="h-px bg-border" />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="rounded-none"
              onClick={(e) => {
                e.stopPropagation()
                centerToContent()
              }}
              title="Center"
            >
              <LocateFixed className="w-4 h-4" />
            </Button>
          </div>
        </div>
        <div
          className="relative bg-[radial-gradient(hsl(var(--muted-foreground)/0.12)_1px,transparent_1px)]"
          style={{
            width: canvasContentSize.width,
            height: canvasContentSize.height,
            minHeight: MIN_CANVAS_HEIGHT,
            backgroundSize: "20px 20px",
            transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.scale})`,
            transformOrigin: "0 0",
          }}
        >
          {normalizedNodes.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
              <div className="text-center p-8 bg-background/80 backdrop-blur-sm rounded-lg border border-dashed border-border">
                <p className="text-sm font-medium text-muted-foreground">Empty canvas</p>
                <p className="text-xs text-muted-foreground mt-1 max-w-[260px]">
                  Add nodes from the library, then use &quot;Draw arrows between nodes&quot; in the sidebar to link them.
                </p>
              </div>
            </div>
          )}
          <svg
            className="absolute inset-0 pointer-events-auto overflow-visible"
            width={canvasContentSize.width}
            height={canvasContentSize.height}
            style={{ overflow: "visible", zIndex: 50 }}
          >
            <defs>
              <marker
                id="workflow-arrow-white"
                markerUnits="userSpaceOnUse"
                markerWidth="14"
                markerHeight="14"
                refX="12"
                refY="3.5"
                orient="auto"
                viewBox="0 0 12 7"
              >
                <path d="M0,0 L12,3.5 L0,7 Z" fill="#ffffff" stroke="#1a1a1a" strokeWidth="0.4" />
              </marker>

              {/* UML markers */}
              <marker
                id="uml-triangle"
                markerUnits="userSpaceOnUse"
                markerWidth="11"
                markerHeight="11"
                refX="10"
                refY="3.85"
                orient="auto"
                viewBox="0 0 11 8"
              >
                <path d="M0,0 L11,4 L0,8 Z" fill="#ffffff" stroke="rgba(0,0,0,0.65)" strokeWidth="0.85" />
              </marker>
              <marker
                id="uml-arrow-open"
                markerUnits="userSpaceOnUse"
                markerWidth="12"
                markerHeight="12"
                refX="10.5"
                refY="4"
                orient="auto"
                viewBox="0 0 11 8"
              >
                <path
                  d="M0.5,1.2 L9.2,4 L0.5,6.8 Z"
                  fill="rgba(15,23,42,0.92)"
                  stroke="rgba(255,255,255,0.95)"
                  strokeWidth="0.5"
                  strokeLinejoin="round"
                />
              </marker>
              <marker
                id="uml-diamond-open"
                markerUnits="userSpaceOnUse"
                markerWidth="12"
                markerHeight="12"
                refX="6"
                refY="6"
                orient="auto"
                viewBox="0 0 12 12"
              >
                <path d="M6,0.8 L11.2,6 L6,11.2 L0.8,6 Z" fill="#ffffff" stroke="rgba(0,0,0,0.65)" strokeWidth="0.85" />
              </marker>
              <marker
                id="uml-diamond-filled"
                markerUnits="userSpaceOnUse"
                markerWidth="12"
                markerHeight="12"
                refX="6"
                refY="6"
                orient="auto"
                viewBox="0 0 12 12"
              >
                <path d="M6,0.8 L11.2,6 L6,11.2 L0.8,6 Z" fill="#111111" stroke="rgba(0,0,0,0.65)" strokeWidth="0.75" />
              </marker>
            </defs>
            <g className="workflow-edges">
              {edges.map((edge) => {
                const source = normalizedNodes.find((n) => n.id === edge.source)
                const target = normalizedNodes.find((n) => n.id === edge.target)
                if (!source || !target) return null
                const d = edgeGeoms.get(edge.id)?.d ?? computeStraightEdgePathForEdge(source, target, edge)

                const uml = isUmlLike ? getEdgeUmlData(edge as any) : null
                const relation: UmlRelationType = (uml?.relationType as UmlRelationType | undefined) ?? "association"
                const dashed = relation === "dependency" || relation === "realization"
                const markerStartRelation =
                  relation === "aggregation"
                    ? "url(#uml-diamond-open)"
                    : relation === "composition"
                      ? "url(#uml-diamond-filled)"
                      : undefined
                // Navigability: keep single direction only. Default association shows an open arrow at the
                // target end so arrowheads stay visible (many AI exports omit navigability metadata).
                const nav = uml?.navigable ?? "none"
                const openArrow = "url(#uml-arrow-open)"
                const markerEndRelation =
                  relation === "generalization" || relation === "realization"
                    ? "url(#uml-triangle)"
                    : relation === "dependency"
                      ? openArrow
                      : relation === "association" && nav === "targetToSource"
                        ? undefined
                        : openArrow
                const markerStart =
                  relation === "association" && nav === "targetToSource"
                    ? openArrow
                    : markerStartRelation
                const markerEnd = markerEndRelation

                return (
                  <g key={edge.id}>
                    <path
                      d={d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={18}
                      strokeLinecap="round"
                      pointerEvents="stroke"
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation()
                        setSelectedNodeId(null)
                        setSelectedEdgeId(edge.id)
                      }}
                    />
                    {/* Wider underlay instead of feDropShadow: SVG filters use objectBoundingBox and
                        can collapse to zero area on perfectly horizontal/vertical strokes, hiding the edge. */}
                    <path
                      d={d}
                      fill="none"
                      stroke="rgba(0,0,0,0.45)"
                      strokeWidth={uml ? 3 : 6}
                      strokeLinecap="round"
                      strokeDasharray={uml && dashed ? "8 6" : undefined}
                    />
                    <path
                      d={d}
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth={uml ? 2 : 3.25}
                      strokeLinecap="round"
                      strokeDasharray={uml && dashed ? "8 6" : undefined}
                      markerEnd={uml ? markerEnd : "url(#workflow-arrow-white)"}
                      markerStart={uml ? markerStart : undefined}
                    />
                  </g>
                )
              })}
            </g>
          </svg>
          {normalizedNodes.map((node) => {
            const def = getNodeById(String((node.data as Record<string, unknown>)?.nodeKind ?? ""), customNodes)
            const kind = def?.kind ?? "custom"
            const selected = node.id === selectedNodeId
            const isArrowSource = arrowLinkActive && linkAnchor?.nodeId === node.id
            const nodeCfg = (node.data as any)?.config ?? {}
            const techKey =
              typeof nodeCfg?.techKey === "string" && String(nodeCfg.techKey).trim()
                ? String(nodeCfg.techKey).trim()
                : (def?.techKey ?? def?.id ?? String((node.data as any)?.nodeKind ?? "")).trim()
            const techSlug =
              typeof nodeCfg?.techSlug === "string" && String(nodeCfg.techSlug).trim()
                ? String(nodeCfg.techSlug).trim()
                : getTechIconSlug({ techKey })
            const logoUrl = typeof nodeCfg?.logoUrl === "string" ? String(nodeCfg.logoUrl) : null
            const styleVariantRaw = (nodeCfg as any)?.styleVariant
            const styleVariant =
              typeof styleVariantRaw === "string" && String(styleVariantRaw).trim() ? String(styleVariantRaw) : "subtle"
            const accent =
              typeof nodeCfg?.accent === "string" && String(nodeCfg.accent).trim()
                ? String(nodeCfg.accent).trim()
                : String(kind).startsWith("cloud:")
                  ? "emerald"
                  : String(kind).startsWith("data:")
                    ? "amber"
                    : String(kind).startsWith("app:")
                      ? "blue"
                      : kind === "security"
                        ? "rose"
                        : kind === "observability"
                          ? "violet"
                          : kind === "devops"
                            ? "cyan"
                            : "neutral"
            const accentBorder =
              accent === "emerald"
                ? "border-emerald-500/60 dark:border-emerald-400/60"
                : accent === "amber"
                  ? "border-amber-500/60 dark:border-amber-400/60"
                  : accent === "blue"
                    ? "border-blue-500/60 dark:border-blue-400/60"
                    : accent === "rose"
                      ? "border-rose-500/60 dark:border-rose-400/60"
                      : accent === "violet"
                        ? "border-violet-500/60 dark:border-violet-400/60"
                        : accent === "cyan"
                          ? "border-cyan-500/60 dark:border-cyan-400/60"
                          : "border-border/80 dark:border-border"
            const accentShadow =
              accent === "emerald"
                ? "shadow-[0_0_0_1px_rgba(16,185,129,0.25)]"
                : accent === "amber"
                  ? "shadow-[0_0_0_1px_rgba(245,158,11,0.25)]"
                  : accent === "blue"
                    ? "shadow-[0_0_0_1px_rgba(59,130,246,0.25)]"
                    : accent === "rose"
                      ? "shadow-[0_0_0_1px_rgba(244,63,94,0.25)]"
                      : accent === "violet"
                        ? "shadow-[0_0_0_1px_rgba(139,92,246,0.25)]"
                        : accent === "cyan"
                          ? "shadow-[0_0_0_1px_rgba(34,211,238,0.22)]"
                          : ""
            const variantClass =
              styleVariant === "glass"
                ? cn("bg-background/60 backdrop-blur-sm", accentBorder, "shadow-md", accentShadow)
                : styleVariant === "outline"
                  ? cn("bg-transparent", accentBorder, "shadow-sm", accentShadow)
                  : styleVariant === "solid"
                    ? cn("bg-card", accentBorder, "shadow-sm", accentShadow)
                    : styleVariant === "gradient"
                      ? cn(
                          "bg-gradient-to-br from-card via-card/90 to-muted/40",
                          accentBorder,
                          "shadow-md",
                          accentShadow
                        )
                      : cn("bg-card", "border-border/80 dark:border-border", "shadow-sm")

            const logoOnlyChrome =
              (styleVariantRaw == null || styleVariantRaw === "") && (Boolean(logoUrl) || Boolean(techSlug))
            const chromeClass = logoOnlyChrome
              ? cn("border-0 shadow-none bg-transparent p-2", "ring-offset-background")
              : undefined
            const w = getNodeWidth(node)
            const h = getNodeHeight(node)
            const umlData = isUmlLike ? ((node.data as any)?.uml ?? null) : null
            const nodeKind = String((node.data as Record<string, unknown>)?.nodeKind ?? "")
            const isUmlNode = Boolean(umlData) || nodeKind.startsWith("uml-")
            const isUmlNote = nodeKind === "uml-note"
            const isUmlPackage = nodeKind === "uml-package"
            const umlAttrs = Array.isArray(umlData?.attributes) ? umlData.attributes : []
            const umlMethods = Array.isArray(umlData?.methods) ? umlData.methods : []
            const umlStereo = typeof umlData?.stereotype === "string" ? umlData.stereotype : ""
            const umlTitle = String((node.data as Record<string, unknown>)?.label ?? "Node")
            const umlStereotypeText =
              umlStereo && umlStereo !== "class"
                ? umlStereo === "value-object"
                  ? "value object"
                  : umlStereo
                : ""
            const umlAttrLines = umlAttrs.length
              ? umlAttrs.map((a: any) => `${a.visibility ? a.visibility[0] : "+"} ${a.name}${a.type ? `: ${a.type}` : ""}`)
              : isUmlNote || isUmlPackage
                ? []
                : ["+ id: string"]
            const umlMethodLines = umlMethods.length
              ? umlMethods.map((m: any) => {
                  const params = Array.isArray(m.params)
                    ? m.params.map((p: any) => `${p.name}${p.type ? `: ${p.type}` : ""}`).join(", ")
                    : ""
                  return `${m.visibility ? m.visibility[0] : "+"} ${m.name}(${params})${m.returnType ? `: ${m.returnType}` : ""}`
                })
              : []
            const headerBg =
              umlStereo === "interface"
                ? "bg-cyan-500/10"
                : umlStereo === "abstract"
                  ? "bg-violet-500/10"
                  : umlStereo === "enum"
                    ? "bg-amber-500/12"
                    : umlStereo === "service"
                      ? "bg-emerald-500/10"
                      : umlStereo === "repository"
                        ? "bg-blue-500/10"
                        : umlStereo === "table"
                          ? "bg-slate-500/10"
                          : umlStereo === "entity"
                            ? "bg-blue-500/8"
                            : "bg-muted/60"
            return (
              <div
                key={node.id}
                data-workflow-node="true"
                className="absolute z-[1] select-none"
                style={{
                  left: node.position.x,
                  top: node.position.y,
                  width: w,
                  height: h,
                }}
                onMouseEnter={() => arrowLinkActive && setHoverNodeId(node.id)}
                onMouseLeave={() => setHoverNodeId(null)}
              >
                {isUmlNode ? (
                  <div
                    className={cn(
                      "relative h-full w-full overflow-hidden rounded-md border-2 bg-background shadow-sm",
                      selected ? "border-primary ring-2 ring-primary/20" : "border-foreground/80",
                      arrowLinkActive && hoverNodeId === node.id && "ring-2 ring-primary/20"
                    )}
                    onMouseDown={(e) => {
                      if (!arrowLinkActive) startNodeDrag(e, node)
                      else e.stopPropagation()
                    }}
                    onClick={(e) => {
                      e.stopPropagation()
                      if (arrowLinkActive) onArrowNodeClick(node.id)
                    }}
                  >
                    {isUmlLike && (arrowLinkActive || selected) && !isUmlNote && !isUmlPackage && (
                      <>
                        {(
                          [
                            { hid: "in-left" as const, cls: "left-1 top-1/2 -translate-y-1/2", tip: "Left side" },
                            { hid: "in-top" as const, cls: "top-1 left-1/2 -translate-x-1/2", tip: "Top side" },
                            { hid: "out-right" as const, cls: "right-1 top-1/2 -translate-y-1/2", tip: "Right side" },
                            { hid: "out-bottom" as const, cls: "bottom-1 left-1/2 -translate-x-1/2", tip: "Bottom side" },
                          ] as const
                        ).map((h) => (
                          <button
                            key={h.hid}
                            type="button"
                            title={`Connect from ${h.tip}`}
                            className={cn(
                              "absolute z-[5] h-2.5 w-2.5 rounded-full border-2 border-background shadow-sm transition-colors",
                              h.cls,
                              arrowLinkActive
                                ? "bg-primary cursor-crosshair ring-1 ring-primary/35 hover:bg-primary/90"
                                : "bg-muted-foreground/45 pointer-events-none"
                            )}
                            onMouseDown={(e) => {
                              if (!arrowLinkActive) return
                              e.stopPropagation()
                              e.preventDefault()
                            }}
                            onClick={(e) => {
                              e.stopPropagation()
                              if (arrowLinkActive) onArrowNodeClick(node.id, h.hid as HandleId)
                            }}
                          />
                        ))}
                      </>
                    )}
                    {arrowLinkActive && isArrowSource && (
                      <span className="absolute -top-2 left-1/2 -translate-x-1/2 text-[10px] font-semibold uppercase tracking-wide text-white bg-neutral-900/90 px-1.5 py-0.5 rounded border border-white/30 whitespace-nowrap z-[3] pointer-events-none">
                        Source
                      </span>
                    )}
                    {isUmlNote ? (
                      <div className="relative h-full w-full overflow-hidden bg-amber-50 text-foreground">
                        <div className="absolute right-0 top-0 h-5 w-5 border-b-2 border-l-2 border-foreground/80 bg-background/70" />
                        <div className="border-b border-foreground/70 px-3 py-2 text-sm font-semibold">{umlTitle}</div>
                        <div className="px-3 py-2 text-xs leading-5 text-muted-foreground whitespace-pre-wrap">
                          {typeof umlData?.note === "string" && umlData.note.trim() ? umlData.note : "Add a note..."}
                        </div>
                      </div>
                    ) : isUmlPackage ? (
                      <div className="relative h-full w-full overflow-hidden bg-background">
                        <div className="inline-flex max-w-[70%] border-b-2 border-r-2 border-foreground/80 bg-muted/60 px-3 py-1 text-xs font-semibold">
                          {typeof umlData?.packageName === "string" && umlData.packageName.trim() ? umlData.packageName : umlTitle}
                        </div>
                        <div className="h-[calc(100%-2rem)] px-3 py-3 text-xs text-muted-foreground">
                          Package boundary
                        </div>
                      </div>
                    ) : (
                      <div className="grid h-full w-full grid-rows-[auto_auto_1fr] bg-background">
                        <div className={cn("border-b border-foreground/70 px-3 py-2 text-center", headerBg)}>
                          {umlStereotypeText ? (
                            <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                              {`<<${umlStereotypeText}>>`}
                            </div>
                          ) : null}
                          <div className="truncate text-sm font-semibold leading-tight">{umlTitle}</div>
                        </div>
                        <div className="min-h-0 border-b border-foreground/70 px-3 py-2 font-mono text-[11px] leading-5">
                          {umlAttrLines.length ? (
                            umlAttrLines.map((line: string, index: number) => (
                              <div key={`attr-${node.id}-${index}`} className="truncate">
                                {line}
                              </div>
                            ))
                          ) : (
                            <div className="text-muted-foreground">No attributes</div>
                          )}
                        </div>
                        <div className="min-h-0 px-3 py-2 font-mono text-[11px] leading-5">
                          {umlMethodLines.length ? (
                            umlMethodLines.map((line: string, index: number) => (
                              <div key={`method-${node.id}-${index}`} className="truncate">
                                {line}
                              </div>
                            ))
                          ) : umlStereo === "table" ? (
                            <div className="text-muted-foreground">Rows / columns only</div>
                          ) : (
                            <div className="text-muted-foreground">No operations</div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <WorkflowNodeShape
                    node={node}
                    selected={selected}
                    isArrowSource={isArrowSource}
                    hovered={arrowLinkActive && hoverNodeId === node.id}
                    className={cn(variantClass, chromeClass)}
                    onMouseDown={(e) => {
                      if (!arrowLinkActive) startNodeDrag(e, node)
                      else e.stopPropagation()
                    }}
                    onClick={(e) => {
                      e.stopPropagation()
                      if (arrowLinkActive) onArrowNodeClick(node.id)
                    }}
                  >
                    {arrowLinkActive && isArrowSource && (
                      <span className="absolute -top-2 left-1/2 -translate-x-1/2 text-[10px] font-semibold uppercase tracking-wide text-white bg-neutral-900/90 px-1.5 py-0.5 rounded border border-white/30 whitespace-nowrap z-[3] pointer-events-none">
                        Source
                      </span>
                    )}
                    <div className="flex items-start gap-2 min-h-0">
                      <div className="shrink-0">
                        <TechIcon
                          cfg={{ techKey, techSlug, logoUrl }}
                          size={26}
                          variant="plain"
                          className="text-foreground"
                          fallbackKind={
                            String(kind).startsWith("cloud:")
                              ? "cloud"
                              : String(kind).startsWith("data:")
                                ? "data"
                                : String(kind).startsWith("app:")
                                  ? "app"
                                  : kind === "security"
                                    ? "security"
                                    : kind === "observability"
                                      ? "observability"
                                      : kind === "devops"
                                        ? "devops"
                                        : "generic"
                          }
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold leading-tight truncate">
                          {String((node.data as Record<string, unknown>)?.label ?? "Node")}
                        </p>
                        <p className="text-xs text-muted-foreground capitalize mt-1">{kind}</p>
                      </div>
                    </div>
                  </WorkflowNodeShape>
                )}
              </div>
            )
          })}
        </div>
      </div>

      <div className="hidden h-full min-h-0 w-72 shrink-0 flex-col overflow-hidden border-l border-border bg-card lg:flex">
        <NodeConfigPanel
          className="border-l-0"
          selectedNode={selectedNode}
          onClose={() => setSelectedNodeId(null)}
          onUpdateNode={onUpdateNode}
          onPatchNode={onPatchNode}
          onDeleteNode={onDeleteNode}
          onDuplicateNode={onDuplicateNode}
        />
      </div>
    </div>
  )
}
