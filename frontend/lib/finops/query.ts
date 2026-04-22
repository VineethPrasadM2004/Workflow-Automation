import type { BreakdownPoint, CostRecord, ExplorerRow, SpendPoint } from "./types"

export function filterCostRecords(
  records: CostRecord[],
  params: { from?: string; to?: string; service?: string; environment?: string; team?: string }
) {
  const from = params.from
  const to = params.to
  return records.filter((r) => {
    if (from && r.date < from) return false
    if (to && r.date > to) return false
    if (params.service && r.service !== params.service) return false
    if (params.environment && r.environment !== params.environment) return false
    if (params.team && r.team !== params.team) return false
    return true
  })
}

export function buildSpendSeries(records: CostRecord[], from: string, to: string): SpendPoint[] {
  const byDate = new Map<string, number>()
  for (const r of records) byDate.set(r.date, (byDate.get(r.date) ?? 0) + r.cost)

  const out: SpendPoint[] = []
  let d = new Date(`${from}T00:00:00.000Z`)
  const end = new Date(`${to}T00:00:00.000Z`)
  for (; d <= end; d = new Date(d.getTime() + 24 * 3600 * 1000)) {
    const y = d.getUTCFullYear()
    const m = String(d.getUTCMonth() + 1).padStart(2, "0")
    const day = String(d.getUTCDate()).padStart(2, "0")
    const key = `${y}-${m}-${day}`
    out.push({ date: key, actual: Number(((byDate.get(key) ?? 0) as number).toFixed(2)) })
  }
  return out
}

export function breakdownBy(records: CostRecord[], key: "service" | "environment"): BreakdownPoint[] {
  const by = new Map<string, number>()
  for (const r of records) by.set((r as any)[key], (by.get((r as any)[key]) ?? 0) + r.cost)
  return [...by.entries()]
    .map(([k, cost]) => ({ key: k, cost: Number(cost.toFixed(0)) }))
    .sort((a, b) => b.cost - a.cost)
}

export function costVsUtilization(records: CostRecord[]): BreakdownPoint[] {
  const bySvc = new Map<string, { cost: number; util: number; n: number }>()
  for (const r of records) {
    const util = (r.cpuUtilization + r.memoryUtilization) / 2
    const cur = bySvc.get(r.service) ?? { cost: 0, util: 0, n: 0 }
    cur.cost += r.cost
    cur.util += util
    cur.n += 1
    bySvc.set(r.service, cur)
  }
  return [...bySvc.entries()].map(([key, v]) => ({
    key,
    cost: Number(v.cost.toFixed(0)),
    utilization: Number((v.util / Math.max(1, v.n)).toFixed(1)),
  }))
}

export function explorerTable(records: CostRecord[]): ExplorerRow[] {
  const bySvc = new Map<string, { cost: number; days: Set<string>; util: number; n: number; first: number; last: number }>()
  for (const r of records) {
    const util = (r.cpuUtilization + r.memoryUtilization) / 2
    const cur =
      bySvc.get(r.service) ??
      ({ cost: 0, days: new Set<string>(), util: 0, n: 0, first: r.cost, last: r.cost } as any)
    cur.cost += r.cost
    cur.days.add(r.date)
    cur.util += util
    cur.n += 1
    cur.last = r.cost
    bySvc.set(r.service, cur)
  }

  const rows: ExplorerRow[] = []
  for (const [svc, v] of bySvc.entries()) {
    const days = Math.max(1, v.days.size)
    const avgDaily = v.cost / days
    const growth = ((v.last - v.first) / Math.max(1, v.first)) * 100
    rows.push({
      service: svc,
      totalCost: Number(v.cost.toFixed(0)),
      avgDailyCost: Number(avgDaily.toFixed(0)),
      growthPct: Number(growth.toFixed(1)),
      utilizationPct: Number((v.util / Math.max(1, v.n)).toFixed(1)),
    })
  }
  return rows.sort((a, b) => b.totalCost - a.totalCost)
}

