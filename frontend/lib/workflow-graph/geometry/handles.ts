import type { HandleBase, HandleId, WorkflowNode } from "../types"
import {
  DEFAULT_NODE_HEIGHT,
  DEFAULT_NODE_WIDTH,
  DIAMOND_INNER_BOX_SCALE,
  getNodeHeight,
  getNodeWidth,
} from "../types"

function parseHandleId(handle: HandleId | null | undefined): { base: HandleBase; idx: number | null; total: number | null } {
  const raw = (handle ?? "out-right").toString()
  const m = /^(in-left|in-top|out-right|out-bottom)(?:@(-?\d+)\/(\d+))?$/.exec(raw)
  const base = ((m?.[1] as HandleBase) ?? "out-right") as HandleBase
  const idx = m?.[2] != null ? Number(m[2]) : null
  const total = m?.[3] != null ? Number(m[3]) : null
  return {
    base,
    idx: Number.isFinite(idx as any) ? (idx as number) : null,
    total: Number.isFinite(total as any) ? (total as number) : null,
  }
}

function clamp(n: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, n))
}

export function getNodeCenter(n: WorkflowNode): { x: number; y: number } {
  const w = getNodeWidth(n)
  const h = getNodeHeight(n)
  if (n.shape === "square") {
    const s = Math.min(w, h)
    const ox = n.position.x + (w - s) / 2
    const oy = n.position.y + (h - s) / 2
    return { x: ox + s / 2, y: oy + s / 2 }
  }
  return { x: n.position.x + w / 2, y: n.position.y + h / 2 }
}

/** Rectangle / square / diamond (bounding box) / cylinder: edge midpoints. */
export function getRectHandlePosition(
  n: WorkflowNode,
  handle: HandleId,
  w: number,
  h: number
): { x: number; y: number } {
  const parsed = parseHandleId(handle)
  const base = parsed.base
  const idx = parsed.idx
  const total = parsed.total
  const x = n.position.x
  const y = n.position.y
  const hasSlots = idx != null && total != null && total > 1
  const frac = hasSlots ? (clamp(idx!, 0, total! - 1) + 1) / (total! + 1) : 0.5
  switch (base) {
    case "in-top":
      return { x: x + w * frac, y }
    case "out-right":
      return { x: x + w, y: y + h * frac }
    case "out-bottom":
      return { x: x + w * frac, y: y + h }
    case "in-left":
    default:
      return { x, y: y + h * frac }
  }
}

/**
 * Circle: cardinal handles on circumference (trigonometry).
 * right → 0, bottom → π/2, left → π, top → -π/2
 */
export function getCircleHandlePosition(n: WorkflowNode, handle: HandleId): { x: number; y: number } {
  const base = parseHandleId(handle).base
  const w = getNodeWidth(n)
  const h = getNodeHeight(n)
  const cx = n.position.x + w / 2
  const cy = n.position.y + h / 2
  const r = Math.min(w, h) / 2
  let theta = 0
  switch (base) {
    case "out-right":
      theta = 0
      break
    case "out-bottom":
      theta = Math.PI / 2
      break
    case "in-left":
      theta = Math.PI
      break
    case "in-top":
      theta = -Math.PI / 2
      break
    default:
      theta = 0
  }
  return {
    x: cx + r * Math.cos(theta),
    y: cy + r * Math.sin(theta),
  }
}

/**
 * Diamond: handles sit on the rotated square’s cardinal vertices (matches `DiamondNode` inner size).
 * The outer node div is still w×h; the visible diamond is centered with side s = min(w,h)*DIAMOND_INNER_BOX_SCALE.
 */
export function getDiamondHandlePosition(n: WorkflowNode, handle: HandleId): { x: number; y: number } {
  const base = parseHandleId(handle).base
  const w = getNodeWidth(n)
  const h = getNodeHeight(n)
  const cx = n.position.x + w / 2
  const cy = n.position.y + h / 2
  const s = Math.min(w, h) * DIAMOND_INNER_BOX_SCALE
  const r = s * Math.SQRT1_2
  switch (base) {
    case "in-top":
      return { x: cx, y: cy - r }
    case "out-right":
      return { x: cx + r, y: cy }
    case "out-bottom":
      return { x: cx, y: cy + r }
    case "in-left":
    default:
      return { x: cx - r, y: cy }
  }
}

export function getHandlePositionForShape(n: WorkflowNode, handle: HandleId | null | undefined): {
  x: number
  y: number
} {
  const shape = n.shape ?? "rectangle"
  const w = getNodeWidth(n)
  const h = getNodeHeight(n)

  switch (shape) {
    case "circle":
      return getCircleHandlePosition(n, (handle ?? "out-right") as HandleId)
    case "diamond":
      return getDiamondHandlePosition(n, (handle ?? "out-right") as HandleId)
    case "square": {
      const s = Math.min(w, h)
      const ox = n.position.x + (w - s) / 2
      const oy = n.position.y + (h - s) / 2
      return getRectHandlePosition(
        { ...n, position: { x: ox, y: oy } },
        (handle ?? "out-right") as HandleId,
        s,
        s
      )
    }
    case "cylinder":
    case "pill":
    case "hex":
    case "parallelogram":
    case "rectangle":
    default:
      return getRectHandlePosition(n, (handle ?? "out-right") as HandleId, w, h)
  }
}
