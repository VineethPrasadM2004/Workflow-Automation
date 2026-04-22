export interface FinOpsDateRange {
  from: string // yyyy-mm-dd
  to: string // yyyy-mm-dd
  period: string // yyyy-mm
}

function isoDate(d: Date) {
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, "0")
  const day = String(d.getUTCDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

function isoMonth(d: Date) {
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, "0")
  return `${y}-${m}`
}

function addDays(d: Date, days: number) {
  const next = new Date(d)
  next.setUTCDate(next.getUTCDate() + days)
  return next
}

/**
 * Client-safe default date window used by FinOps UI.
 * Uses last-30-days ending "today" in UTC.
 */
export function getFinOpsDefaultRange(now = new Date()): FinOpsDateRange {
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const from = addDays(to, -29)
  return { from: isoDate(from), to: isoDate(to), period: isoMonth(to) }
}

