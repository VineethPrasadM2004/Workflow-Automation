import type { Edge } from "@xyflow/react"
import type { WorkflowNode } from "../types"
import type { HandleId } from "../types"
import { DIAMOND_INNER_BOX_SCALE, getNodeHeight, getNodeWidth } from "../types"
import { unitVector } from "./vectors"
import { getNodeCenter } from "./handles"
import { getHandlePositionForShape } from "./handles"
import { pickHandlesBetweenNodes } from "./direction"

/**
 * Circle: attach on boundary along direction toward the other node (not only cardinal handles).
 */
function circleBoundaryToward(from: WorkflowNode, toward: { x: number; y: number }): { x: number; y: number } {
  const c = getNodeCenter(from)
  const dx = toward.x - c.x
  const dy = toward.y - c.y
  const { ux, uy } = unitVector(dx, dy)
  const w = getNodeWidth(from)
  const h = getNodeHeight(from)
  const r = Math.min(w, h) / 2
  return { x: c.x + ux * r, y: c.y + uy * r }
}

/** Intersection of ray center → `toward` with the visible diamond (Manhattan rhombus); matches `DiamondNode`. */
function diamondBoundaryToward(from: WorkflowNode, toward: { x: number; y: number }): { x: number; y: number } {
  const c = getNodeCenter(from)
  const dx = toward.x - c.x
  const dy = toward.y - c.y
  const { ux, uy } = unitVector(dx, dy)
  const w = getNodeWidth(from)
  const h = getNodeHeight(from)
  const s = Math.min(w, h) * DIAMOND_INNER_BOX_SCALE
  const r = s * Math.SQRT1_2
  const denom = Math.abs(ux) + Math.abs(uy)
  const t = denom < 1e-10 ? r : r / denom
  return { x: c.x + ux * t, y: c.y + uy * t }
}

/** Raw attachment for edge drawing (before shorten). */
export function getEdgeAttachmentPoints(source: WorkflowNode, target: WorkflowNode): {
  raw1: { x: number; y: number }
  raw2: { x: number; y: number }
} {
  const sShape = source.shape ?? "rectangle"
  const tShape = target.shape ?? "rectangle"
  const handles = pickHandlesBetweenNodes(source, target)

  let raw1: { x: number; y: number }
  let raw2: { x: number; y: number }

  if (sShape === "circle") {
    raw1 = circleBoundaryToward(source, getNodeCenter(target))
  } else if (sShape === "diamond") {
    raw1 = diamondBoundaryToward(source, getNodeCenter(target))
  } else {
    raw1 = getHandlePositionForShape(source, handles.sourceHandle)
  }

  if (tShape === "circle") {
    raw2 = circleBoundaryToward(target, getNodeCenter(source))
  } else if (tShape === "diamond") {
    raw2 = diamondBoundaryToward(target, getNodeCenter(source))
  } else {
    raw2 = getHandlePositionForShape(target, handles.targetHandle)
  }

  return { raw1, raw2 }
}

/**
 * Same as getEdgeAttachmentPoints, but allows explicit handle overrides (from stored edge data).
 * Circles still attach on boundary toward the other node for best visuals.
 */
export function getEdgeAttachmentPointsWithHandles(
  source: WorkflowNode,
  target: WorkflowNode,
  sourceHandle?: HandleId | null,
  targetHandle?: HandleId | null
): { raw1: { x: number; y: number }; raw2: { x: number; y: number } } {
  const sShape = source.shape ?? "rectangle"
  const tShape = target.shape ?? "rectangle"

  const fallback = pickHandlesBetweenNodes(source, target)
  const sh = (sourceHandle ?? fallback.sourceHandle) as HandleId
  const th = (targetHandle ?? fallback.targetHandle) as HandleId

  const raw1 =
    sShape === "circle"
      ? circleBoundaryToward(source, getNodeCenter(target))
      : sShape === "diamond"
        ? diamondBoundaryToward(source, getNodeCenter(target))
        : getHandlePositionForShape(source, sh)
  const raw2 =
    tShape === "circle"
      ? circleBoundaryToward(target, getNodeCenter(source))
      : tShape === "diamond"
        ? diamondBoundaryToward(target, getNodeCenter(source))
        : getHandlePositionForShape(target, th)
  return { raw1, raw2 }
}

export function refreshEdgesHandles(ns: WorkflowNode[], es: Edge[]): Edge[] {
  return es.map((e) => {
    const s = ns.find((n) => n.id === e.source) as WorkflowNode | undefined
    const t = ns.find((n) => n.id === e.target) as WorkflowNode | undefined
    if (!s || !t) return e
    const { sourceHandle, targetHandle } = pickHandlesBetweenNodes(s, t)
    return { ...e, sourceHandle, targetHandle }
  })
}
