import type { WorkflowNode } from "../types"
import { shortenSegment } from "./vectors"
import { getEdgeAttachmentPoints, getEdgeAttachmentPointsWithHandles } from "./attachments"
import type { Edge } from "@xyflow/react"
import { getNodeCenter } from "./handles"

const INSET_START = 6
const INSET_END = 18

// Straight edges are rendered below node bodies (z-0 vs nodes z-[1]).
// When source/target are axis-aligned, a perfectly “border-to-border” line can
// end up fully covered under one of the node overlays. To prevent that:
// - extend endpoints outward from each node
// - for axis-aligned (dx ~= 0 or dy ~= 0), offset the line slightly
//   perpendicular to the direction (still a straight line).
const STRAIGHT_EXTEND_START = 10
const STRAIGHT_EXTEND_END = 10
const AXIS_ALIGN_EPS = 2 // px
// Make the perpendicular offset large enough to escape node body coverage
// even when the edge renders behind the nodes.
const STRAIGHT_AXIS_OFFSET = 20 // px

/** Avoid zero-length / sub-pixel SVG segments (markers and filters may hide them). */
const MIN_STRAIGHT_VISIBLE_LENGTH = 14

function ensureMinVisibleStraightSegment(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  dir: { ux: number; uy: number }
): { x1: number; y1: number; x2: number; y2: number } {
  const dx = x2 - x1
  const dy = y2 - y1
  const len = Math.hypot(dx, dy)
  if (len >= MIN_STRAIGHT_VISIBLE_LENGTH) return { x1, y1, x2, y2 }

  let ux: number
  let uy: number
  if (len < 1e-6) {
    ux = dir.ux
    uy = dir.uy
  } else {
    ux = dx / len
    uy = dy / len
  }

  const half = MIN_STRAIGHT_VISIBLE_LENGTH / 2
  const mx = (x1 + x2) / 2
  const my = (y1 + y2) / 2
  return {
    x1: mx - ux * half,
    y1: my - uy * half,
    x2: mx + ux * half,
    y2: my + uy * half,
  }
}

function applyAxisOffsetIfAligned(x1: number, y1: number, x2: number, y2: number) {
  const dx = x2 - x1
  const dy = y2 - y1
  // Offset only when line is close to horizontal or vertical.
  if (Math.abs(dx) > AXIS_ALIGN_EPS && Math.abs(dy) > AXIS_ALIGN_EPS) return { x1, y1, x2, y2 }

  const len = Math.hypot(dx, dy) || 1
  const ux = dx / len
  const uy = dy / len

  // Perpendicular unit vector.
  const px = -uy
  const py = ux

  return {
    x1: x1 + px * STRAIGHT_AXIS_OFFSET,
    y1: y1 + py * STRAIGHT_AXIS_OFFSET,
    x2: x2 + px * STRAIGHT_AXIS_OFFSET,
    y2: y2 + py * STRAIGHT_AXIS_OFFSET,
  }
}

function computeStraightDirection(
  source: WorkflowNode,
  target: WorkflowNode,
  raw1: { x: number; y: number },
  raw2: { x: number; y: number }
): { ux: number; uy: number } {
  // Normal direction from attachment points.
  let dx = raw2.x - raw1.x
  let dy = raw2.y - raw1.y
  let len = Math.hypot(dx, dy)

  // If the handles touch exactly (dx=dy=0), fall back to centers direction
  // so we still draw a visible non-zero segment + marker.
  if (len < 1e-6) {
    const sc = getNodeCenter(source)
    const tc = getNodeCenter(target)
    dx = tc.x - sc.x
    dy = tc.y - sc.y
    len = Math.hypot(dx, dy)
  }

  if (len < 1e-6) return { ux: 1, uy: 0 }
  return { ux: dx / len, uy: dy / len }
}

export function computeEdgeLine(source: WorkflowNode, target: WorkflowNode): {
  x1: number
  y1: number
  x2: number
  y2: number
} {
  const { raw1, raw2 } = getEdgeAttachmentPoints(source, target)
  const { a, b } = shortenSegment(raw1, raw2, INSET_START, INSET_END)
  return { x1: a.x, y1: a.y, x2: b.x, y2: b.y }
}

/** SVG path for a straight segment between attachment points (same insets as bezier). */
export function computeStraightEdgePath(source: WorkflowNode, target: WorkflowNode): string {
  const { raw1, raw2 } = getEdgeAttachmentPoints(source, target)
  const { ux, uy } = computeStraightDirection(source, target, raw1, raw2)

  // Push the segment endpoint away from each node so the line + marker
  // are not completely hidden under the node bodies.
  let x1 = raw1.x + ux * STRAIGHT_EXTEND_START
  let y1 = raw1.y + uy * STRAIGHT_EXTEND_START
  let x2 = raw2.x - ux * STRAIGHT_EXTEND_END
  let y2 = raw2.y - uy * STRAIGHT_EXTEND_END

  // If the nodes are extremely close, don't invert the segment.
  if (Math.hypot(x2 - x1, y2 - y1) < 1) {
    x1 = raw1.x
    y1 = raw1.y
    x2 = raw2.x
    y2 = raw2.y
  }

  const adjusted = applyAxisOffsetIfAligned(x1, y1, x2, y2)
  const out = ensureMinVisibleStraightSegment(adjusted.x1, adjusted.y1, adjusted.x2, adjusted.y2, { ux, uy })
  return `M ${out.x1} ${out.y1} L ${out.x2} ${out.y2}`
}

/** Straight edge respecting stored handles when present. */
export function computeStraightEdgePathForEdge(
  source: WorkflowNode,
  target: WorkflowNode,
  edge: Pick<Edge, "sourceHandle" | "targetHandle">
): string {
  const { raw1, raw2 } = getEdgeAttachmentPointsWithHandles(
    source,
    target,
    (edge.sourceHandle as any) ?? null,
    (edge.targetHandle as any) ?? null
  )
  const { ux, uy } = computeStraightDirection(source, target, raw1, raw2)

  let x1 = raw1.x + ux * STRAIGHT_EXTEND_START
  let y1 = raw1.y + uy * STRAIGHT_EXTEND_START
  let x2 = raw2.x - ux * STRAIGHT_EXTEND_END
  let y2 = raw2.y - uy * STRAIGHT_EXTEND_END

  if (Math.hypot(x2 - x1, y2 - y1) < 1) {
    x1 = raw1.x
    y1 = raw1.y
    x2 = raw2.x
    y2 = raw2.y
  }

  const adjusted = applyAxisOffsetIfAligned(x1, y1, x2, y2)
  const out = ensureMinVisibleStraightSegment(adjusted.x1, adjusted.y1, adjusted.x2, adjusted.y2, { ux, uy })
  return `M ${out.x1} ${out.y1} L ${out.x2} ${out.y2}`
}

type Rect = { id?: string; x: number; y: number; w: number; h: number }
type Pt = { x: number; y: number }

function expandRect(r: Rect, pad: number): Rect {
  return { ...r, x: r.x - pad, y: r.y - pad, w: r.w + pad * 2, h: r.h + pad * 2 }
}

function segIntersectsRect(a: Pt, b: Pt, r: Rect): boolean {
  const minX = r.x
  const minY = r.y
  const maxX = r.x + r.w
  const maxY = r.y + r.h

  const ax = a.x
  const ay = a.y
  const bx = b.x
  const by = b.y

  // Axis-aligned segments only.
  if (Math.abs(ax - bx) < 1e-6) {
    const x = ax
    if (x < minX || x > maxX) return false
    const y1 = Math.min(ay, by)
    const y2 = Math.max(ay, by)
    return y2 >= minY && y1 <= maxY
  }
  if (Math.abs(ay - by) < 1e-6) {
    const y = ay
    if (y < minY || y > maxY) return false
    const x1 = Math.min(ax, bx)
    const x2 = Math.max(ax, bx)
    return x2 >= minX && x1 <= maxX
  }
  return false
}

function polylineIntersectsAnyRect(points: Pt[], rects: Rect[]): boolean {
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!
    const b = points[i + 1]!
    for (const r of rects) {
      if (segIntersectsRect(a, b, r)) return true
    }
  }
  return false
}

function polylineLength(points: Pt[]): number {
  let sum = 0
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!
    const b = points[i + 1]!
    sum += Math.hypot(b.x - a.x, b.y - a.y)
  }
  return sum
}

function toSvgPath(points: Pt[]): string {
  if (points.length === 0) return ""
  const parts = [`M ${points[0]!.x} ${points[0]!.y}`]
  for (let i = 1; i < points.length; i++) {
    parts.push(`L ${points[i]!.x} ${points[i]!.y}`)
  }
  return parts.join(" ")
}

/**
 * Pull the first/last polyline points slightly along the incident segments so SVG markers
 * (arrowheads, diamonds) sit outside thick node chrome instead of vanishing on the border.
 */
export function insetOrthogonalPolylineEndpoints(points: Pt[], insetStart: number, insetEnd: number): Pt[] {
  if (points.length < 2) return points
  const out = points.map((p) => ({ ...p }))
  {
    const ax = out[0]!.x
    const ay = out[0]!.y
    const bx = out[1]!.x
    const by = out[1]!.y
    const len = Math.hypot(bx - ax, by - ay)
    if (len > 1e-3) {
      const ux = (bx - ax) / len
      const uy = (by - ay) / len
      const t = Math.min(insetStart, len * 0.45)
      out[0] = { x: ax + ux * t, y: ay + uy * t }
    }
  }
  {
    const n = out.length
    const ax = out[n - 2]!.x
    const ay = out[n - 2]!.y
    const bx = out[n - 1]!.x
    const by = out[n - 1]!.y
    const len = Math.hypot(bx - ax, by - ay)
    if (len > 1e-3) {
      const ux = (bx - ax) / len
      const uy = (by - ay) / len
      const t = Math.min(insetEnd, len * 0.45)
      out[n - 1] = { x: bx - ux * t, y: by - uy * t }
    }
  }
  return out
}

function orthogonalHV(a: Pt, b: Pt, midX: number): Pt[] {
  return [{ x: a.x, y: a.y }, { x: midX, y: a.y }, { x: midX, y: b.y }, { x: b.x, y: b.y }]
}

function orthogonalVH(a: Pt, b: Pt, midY: number): Pt[] {
  return [{ x: a.x, y: a.y }, { x: a.x, y: midY }, { x: b.x, y: midY }, { x: b.x, y: b.y }]
}

/**
 * Orthogonal path (Manhattan) that tries to avoid node rectangles.
 * Deterministic and cheap: tries HV/VH, otherwise picks a detour lane.
 */
export function computeOrthogonalEdgePolylineForEdge(
  source: WorkflowNode,
  target: WorkflowNode,
  edge: Pick<Edge, "sourceHandle" | "targetHandle">,
  obstacles: Rect[],
  opts?: { pad?: number; lane?: number; step?: number }
): Pt[] {
  const pad = Math.max(12, opts?.pad ?? 34)
  const lane = typeof opts?.lane === "number" && Number.isFinite(opts.lane) ? Math.trunc(opts.lane) : 0
  const rects = obstacles.map((r) => expandRect(r, pad))

  const { raw1, raw2 } = getEdgeAttachmentPointsWithHandles(
    source,
    target,
    (edge.sourceHandle as any) ?? null,
    (edge.targetHandle as any) ?? null
  )

  const a: Pt = { x: raw1.x, y: raw1.y }
  const b: Pt = { x: raw2.x, y: raw2.y }

  const step = Math.max(opts?.step ?? 0, Math.max(54, pad + 20))
  const laneShift = lane * step * 0.35

  // Candidate 1: horizontal then vertical (via midX)
  const midX = (a.x + b.x) / 2 + laneShift
  const hv = orthogonalHV(a, b, midX)

  // Candidate 2: vertical then horizontal (via midY)
  const midY = (a.y + b.y) / 2 + laneShift
  const vh = orthogonalVH(a, b, midY)

  const hvHit = polylineIntersectsAnyRect(hv, rects)
  const vhHit = polylineIntersectsAnyRect(vh, rects)
  if (!hvHit && !vhHit) return polylineLength(hv) <= polylineLength(vh) ? hv : vh
  if (!hvHit) return hv
  if (!vhHit) return vh

  // Try a fan of orthogonal routes with shifted bend lines (helps dense class diagrams).
  const midX0 = (a.x + b.x) / 2 + laneShift
  const midY0 = (a.y + b.y) / 2 + laneShift
  const fan: Pt[][] = []
  for (let k = -8; k <= 8; k++) {
    if (k === 0) continue
    fan.push(orthogonalHV(a, b, midX0 + k * step * 0.42))
    fan.push(orthogonalVH(a, b, midY0 + k * step * 0.38))
  }
  let bestFree: Pt[] | null = null
  let bestLen = Number.POSITIVE_INFINITY
  for (const c of fan) {
    if (polylineIntersectsAnyRect(c, rects)) continue
    const L = polylineLength(c)
    if (L < bestLen) {
      bestLen = L
      bestFree = c
    }
  }
  if (bestFree) return bestFree

  // Detour lane: route above or below the bounding band between a and b.
  // Use lane index to spread multiple edges.
  const minY = Math.min(a.y, b.y)
  const maxY = Math.max(a.y, b.y)
  const span = maxY - minY
  const dir = span < 140 ? 1 : -1 // for compact graphs, prefer going below
  const detourY = (dir > 0 ? maxY + pad + step : minY - pad - step) + lane * step * dir

  const d1 = orthogonalVH(a, b, detourY)
  const d2 = orthogonalHV(a, b, midX + (lane % 2 === 0 ? 1 : -1) * step)

  // Pick best of two detours by intersection count and length.
  const cands = [d1, d2]
  let best = d1
  let bestScore = Number.POSITIVE_INFINITY
  for (const c of cands) {
    let hits = 0
    for (let i = 0; i < c.length - 1; i++) {
      const p = c[i]!
      const q = c[i + 1]!
      for (const r of rects) if (segIntersectsRect(p, q, r)) hits++
    }
    const score = hits * 10_000 + polylineLength(c)
    if (score < bestScore) {
      bestScore = score
      best = c
    }
  }
  return best
}

export function computeOrthogonalEdgePathForEdge(
  source: WorkflowNode,
  target: WorkflowNode,
  edge: Pick<Edge, "sourceHandle" | "targetHandle">,
  obstacles: Rect[],
  opts?: { pad?: number; lane?: number }
): string {
  return toSvgPath(computeOrthogonalEdgePolylineForEdge(source, target, edge, obstacles, opts))
}

/** Quadratic bezier control: slight bend via midpoint offset along perpendicular. */
export function computeBezierEdgePath(
  source: WorkflowNode,
  target: WorkflowNode,
  bend = 0.15
): string {
  const { raw1, raw2 } = getEdgeAttachmentPoints(source, target)
  const { a: p0, b: p2 } = shortenSegment(raw1, raw2, INSET_START, INSET_END)
  const mx = (p0.x + p2.x) / 2
  const my = (p0.y + p2.y) / 2
  const dx = p2.x - p0.x
  const dy = p2.y - p0.y
  const len = Math.hypot(dx, dy) || 1
  const px = (-dy / len) * len * bend
  const py = (dx / len) * len * bend
  const cx = mx + px
  const cy = my + py
  return `M ${p0.x} ${p0.y} Q ${cx} ${cy} ${p2.x} ${p2.y}`
}

/** Same as computeBezierEdgePath, but respects stored edge handles when present. */
export function computeBezierEdgePathForEdge(source: WorkflowNode, target: WorkflowNode, edge: Pick<Edge, "sourceHandle" | "targetHandle">, bend = 0.15): string {
  const { raw1, raw2 } = getEdgeAttachmentPointsWithHandles(
    source,
    target,
    (edge.sourceHandle as any) ?? null,
    (edge.targetHandle as any) ?? null
  )
  const { a: p0, b: p2 } = shortenSegment(raw1, raw2, INSET_START, INSET_END)
  const mx = (p0.x + p2.x) / 2
  const my = (p0.y + p2.y) / 2
  const dx = p2.x - p0.x
  const dy = p2.y - p0.y
  const len = Math.hypot(dx, dy) || 1
  const px = (-dy / len) * len * bend
  const py = (dx / len) * len * bend
  const cx = mx + px
  const cy = my + py
  return `M ${p0.x} ${p0.y} Q ${cx} ${cy} ${p2.x} ${p2.y}`
}
