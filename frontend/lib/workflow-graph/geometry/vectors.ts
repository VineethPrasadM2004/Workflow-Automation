export function distance(dx: number, dy: number): number {
  return Math.hypot(dx, dy)
}

export function unitVector(dx: number, dy: number): { ux: number; uy: number } {
  const len = Math.hypot(dx, dy)
  if (len < 1e-10) return { ux: 1, uy: 0 }
  return { ux: dx / len, uy: dy / len }
}

export function shortenSegment(
  a: { x: number; y: number },
  b: { x: number; y: number },
  insetStart: number,
  insetEnd: number
): { a: { x: number; y: number }; b: { x: number; y: number } } {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy)
  if (len < 1e-6) return { a, b }
  const ux = dx / len
  const uy = dy / len
  const cap = Math.max(0, (len - 4) / 2)
  const ia = Math.min(insetStart, cap)
  const ib = Math.min(insetEnd, cap)
  return {
    a: { x: a.x + ux * ia, y: a.y + uy * ia },
    b: { x: b.x - ux * ib, y: b.y - uy * ib },
  }
}

export function snapToGrid(value: number, grid: number): number {
  return Math.round(value / grid) * grid
}
