import type {
  AnomalyRecord,
  BudgetRecord,
  CostRecord,
  ExplorerRow,
  FinOpsEnvironment,
  FinOpsSummary,
  ForecastRecord,
  RecommendationRecord,
  ResourceInsightRecord,
  SpendPoint,
} from "./types"

const SERVICES = ["EC2", "RDS", "S3", "Lambda", "EKS", "ElastiCache", "CloudFront", "OpenSearch"]
const REGIONS = ["us-east-1", "us-west-2", "eu-west-1"]
const TEAMS = ["Platform", "Data", "Security", "Growth", "Core"]
const RESOURCE_TYPES = ["compute", "database", "storage", "network", "cache", "search"]
const ENVIRONMENTS: FinOpsEnvironment[] = ["prod", "staging", "dev"]

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n))
}

function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hashString(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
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

function pick<T>(rng: () => number, arr: T[]) {
  return arr[Math.floor(rng() * arr.length)]
}

function stableId(prefix: string, parts: string[]) {
  return `${prefix}_${hashString(parts.join("|")).toString(16)}`
}

export function generateCostRecords(params: {
  from: string
  to: string
  seed?: number
  service?: string
  environment?: string
  team?: string
}) {
  const fromD = new Date(`${params.from}T00:00:00.000Z`)
  const toD = new Date(`${params.to}T00:00:00.000Z`)
  const seed = params.seed ?? hashString(`${params.from}|${params.to}`)
  const rng = mulberry32(seed)

  const records: CostRecord[] = []
  for (let d = new Date(fromD); d <= toD; d = addDays(d, 1)) {
    const dayIndex = Math.floor((d.getTime() - fromD.getTime()) / (24 * 3600 * 1000))
    const season = 1 + 0.12 * Math.sin(dayIndex / 7) + 0.08 * Math.cos(dayIndex / 17)

    for (const env of ENVIRONMENTS) {
      if (params.environment && env !== params.environment) continue
      const envMultiplier = env === "prod" ? 1.0 : env === "staging" ? 0.35 : 0.18

      for (const team of TEAMS) {
        if (params.team && team !== params.team) continue
        const teamMultiplier =
          team === "Platform" ? 1.0 : team === "Core" ? 0.85 : team === "Growth" ? 0.75 : team === "Data" ? 0.7 : 0.55

        for (const svc of SERVICES) {
          if (params.service && svc !== params.service) continue
          const base =
            (svc === "EC2"
              ? 220
              : svc === "RDS"
                ? 150
                : svc === "EKS"
                  ? 140
                  : svc === "S3"
                    ? 90
                    : svc === "CloudFront"
                      ? 70
                      : svc === "ElastiCache"
                        ? 80
                        : svc === "OpenSearch"
                          ? 65
                          : 55) * envMultiplier * teamMultiplier

          const noise = 0.82 + rng() * 0.45
          const occasionalSpike = rng() < 0.015 ? 1.7 + rng() * 1.2 : 1
          const cost = Math.max(0, base * season * noise * occasionalSpike)

          const cpu = clamp(18 + rng() * 72 - (svc === "S3" || svc === "CloudFront" ? 10 : 0), 1, 98)
          const mem = clamp(22 + rng() * 65 - (svc === "Lambda" ? 8 : 0), 1, 98)
          const idle = clamp(100 - (cpu * 0.65 + mem * 0.35) + rng() * 12 - (env === "prod" ? 8 : 0), 0, 98)
          const storage = clamp(40 + rng() * 260 + (svc === "S3" ? 260 : 0), 10, 900)

          records.push({
            service: svc,
            date: isoDate(d),
            cost: Number(cost.toFixed(2)),
            cpuUtilization: Number(cpu.toFixed(1)),
            memoryUtilization: Number(mem.toFixed(1)),
            storageUsage: Number(storage.toFixed(1)),
            idlePercentage: Number(idle.toFixed(1)),
            environment: env,
            team,
            region: pick(rng, REGIONS),
            resourceType:
              svc === "RDS"
                ? "database"
                : svc === "S3"
                  ? "storage"
                  : svc === "CloudFront"
                    ? "network"
                    : svc === "ElastiCache"
                      ? "cache"
                      : svc === "OpenSearch"
                        ? "search"
                        : svc === "Lambda"
                          ? "compute"
                          : pick(rng, RESOURCE_TYPES),
          })
        }
      }
    }
  }
  return records
}

export function computeSummary(records: CostRecord[], period: string): FinOpsSummary {
  const totalMonthlySpend = records.reduce((a, r) => a + r.cost, 0)
  const services = new Set(records.map((r) => r.service))
  const idleResourceCount = Math.round(records.filter((r) => r.idlePercentage >= 65 && r.environment === "prod").length / 20)
  const anomalyCount = Math.max(0, Math.round(records.filter((r) => r.cost > 450 && r.environment === "prod").length / 60))
  const estimatedSavings = Math.round(records.reduce((a, r) => a + (r.idlePercentage >= 65 ? r.cost * 0.22 : 0), 0))
  const costChangePct = 0.06 + (hashString(period) % 11) / 100
  return {
    period,
    totalMonthlySpend: Number(totalMonthlySpend.toFixed(0)),
    costChangePct: Number((costChangePct * 100).toFixed(1)),
    activeServicesCount: services.size,
    idleResourceCount,
    anomalyCount,
    estimatedSavings,
  }
}

export function buildSpendSeries(records: CostRecord[], from: string, to: string): SpendPoint[] {
  const byDate = new Map<string, number>()
  for (const r of records) byDate.set(r.date, (byDate.get(r.date) ?? 0) + r.cost)
  const fromD = new Date(`${from}T00:00:00.000Z`)
  const toD = new Date(`${to}T00:00:00.000Z`)
  const out: SpendPoint[] = []
  for (let d = new Date(fromD); d <= toD; d = addDays(d, 1)) {
    out.push({ date: isoDate(d), actual: Number((byDate.get(isoDate(d)) ?? 0).toFixed(2)) })
  }
  return out
}

export function buildServiceBreakdown(records: CostRecord[]) {
  const by = new Map<string, number>()
  for (const r of records) by.set(r.service, (by.get(r.service) ?? 0) + r.cost)
  return [...by.entries()]
    .map(([key, cost]) => ({ key, cost: Number(cost.toFixed(0)) }))
    .sort((a, b) => b.cost - a.cost)
}

export function buildEnvironmentBreakdown(records: CostRecord[]) {
  const by = new Map<string, number>()
  for (const r of records) by.set(r.environment, (by.get(r.environment) ?? 0) + r.cost)
  return [...by.entries()]
    .map(([key, cost]) => ({ key, cost: Number(cost.toFixed(0)) }))
    .sort((a, b) => b.cost - a.cost)
}

export function buildCostVsUtilization(records: CostRecord[]) {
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
    cost: Number((v.cost / 1).toFixed(0)),
    utilization: Number((v.util / v.n).toFixed(1)),
  }))
}

export function buildAnomalies(params: {
  from: string
  to: string
  seed?: number
  severity?: string
  service?: string
}) {
  const seed = params.seed ?? hashString(`anoms|${params.from}|${params.to}|${params.service ?? ""}`)
  const rng = mulberry32(seed)
  const fromD = new Date(`${params.from}T00:00:00.000Z`)
  const toD = new Date(`${params.to}T00:00:00.000Z`)

  const anomalies: AnomalyRecord[] = []
  const count = 10 + Math.floor(rng() * 12)
  for (let i = 0; i < count; i++) {
    const svc = params.service ?? pick(rng, SERVICES)
    const d = addDays(fromD, Math.floor(rng() * (Math.max(1, Math.round((toD.getTime() - fromD.getTime()) / (24 * 3600 * 1000))) + 1)))
    const sev = rng() < 0.25 ? "high" : rng() < 0.62 ? "medium" : "low"
    if (params.severity && sev !== params.severity) continue
    const expected = 220 + rng() * 520
    const dev = sev === "high" ? 0.7 + rng() * 0.9 : sev === "medium" ? 0.35 + rng() * 0.55 : 0.18 + rng() * 0.28
    const actual = expected * (1 + dev)
    anomalies.push({
      id: stableId("anom", [svc, isoDate(d), String(i)]),
      service: svc,
      date: new Date(d.getTime() + Math.floor(rng() * 24) * 3600 * 1000).toISOString(),
      anomalyScore: Number((0.55 + rng() * 0.44).toFixed(2)),
      severity: sev as any,
      expectedCost: Number(expected.toFixed(2)),
      actualCost: Number(actual.toFixed(2)),
      explanation:
        sev === "high"
          ? "Spend spiked sharply vs baseline. Likely scaling event or unexpected traffic. Review recent deployments and execution-triggered workloads."
          : sev === "medium"
            ? "Spend deviated above expected range. Could be gradual usage increase or noisy batch jobs."
            : "Minor deviation above baseline. Monitor for recurrence.",
      relatedExecutionId: rng() < 0.55 ? stableId("exec", [svc, isoDate(d), "x"]) : undefined,
      environment: pick(rng, ENVIRONMENTS),
      team: pick(rng, TEAMS),
    })
  }
  return anomalies
}

export function buildRecommendations(seed?: number): RecommendationRecord[] {
  const rng = mulberry32(seed ?? hashString("recs"))
  const base: Omit<RecommendationRecord, "id">[] = [
    {
      type: "idle-resource",
      title: "Terminate idle compute",
      message: "Instances with <5% utilization for 7+ days are likely safe to stop or scale down.",
      service: "EC2",
      priority: "high",
      estimatedSavings: 420,
    },
    {
      type: "overprovisioning",
      title: "Right-size database class",
      message: "RDS workloads averaging <20% CPU can be moved to smaller instance families.",
      service: "RDS",
      priority: "medium",
      estimatedSavings: 280,
    },
    {
      type: "forecast-risk",
      title: "Reduce data egress growth",
      message: "CloudFront costs trending upward; consider caching policy and compression tuning.",
      service: "CloudFront",
      priority: "medium",
      estimatedSavings: 160,
    },
    {
      type: "anomaly-driven",
      title: "Investigate EKS scale events",
      message: "Unusual node scaling correlates with recent workflow executions.",
      service: "EKS",
      priority: "high",
      estimatedSavings: 310,
    },
  ]

  return base.map((r, idx) => ({
    ...r,
    id: stableId("rec", [r.type, r.service, String(idx)]),
    relatedResourceId: rng() < 0.5 ? stableId("res", [r.service, "id"]) : undefined,
    relatedExecutionId: rng() < 0.6 ? stableId("exec", [r.service, "rel"]) : undefined,
    details: {
      confidence: Number((0.66 + rng() * 0.28).toFixed(2)),
      model: "finops-v1",
    },
  }))
}

export function buildForecast(periodStart: string, services?: string[]): ForecastRecord[] {
  const seed = hashString(`forecast|${periodStart}|${(services ?? []).join(",")}`)
  const rng = mulberry32(seed)
  const baseDate = new Date(`${periodStart}-01T00:00:00.000Z`)
  const svcs = services && services.length > 0 ? services : SERVICES.slice(0, 5)
  const out: ForecastRecord[] = []
  for (let m = 0; m < 4; m++) {
    const d = new Date(baseDate)
    d.setUTCMonth(d.getUTCMonth() + m)
    for (const svc of svcs) {
      const base = svc === "EC2" ? 7400 : svc === "RDS" ? 3600 : svc === "EKS" ? 2800 : svc === "S3" ? 2100 : 1500
      const growth = 1 + 0.03 * m + (rng() - 0.5) * 0.05
      out.push({
        service: svc,
        period: isoMonth(d),
        predictedCost: Number((base * growth).toFixed(0)),
        confidence: Number((0.62 + rng() * 0.32).toFixed(2)),
      })
    }
  }
  return out
}

export function buildBudgets(period: string): BudgetRecord[] {
  const rng = mulberry32(hashString(`budgets|${period}`))
  const out: BudgetRecord[] = []
  for (const env of ENVIRONMENTS) {
    for (const team of TEAMS.slice(0, 4)) {
      const limit = env === "prod" ? 16000 + Math.floor(rng() * 6000) : env === "staging" ? 5000 + Math.floor(rng() * 2000) : 2500 + Math.floor(rng() * 1400)
      const current = Math.floor(limit * (0.55 + rng() * 0.5))
      const predicted = Math.floor(current * (1.03 + rng() * 0.12))
      out.push({
        id: stableId("budget", [env, team, period]),
        name: `${team} (${env})`,
        team,
        environment: env,
        period,
        limit,
        current,
        predictedEndOfMonth: predicted,
      })
    }
  }
  return out
}

export function buildResourceInsights(seed?: number): ResourceInsightRecord[] {
  const rng = mulberry32(seed ?? hashString("resources"))
  const out: ResourceInsightRecord[] = []
  for (let i = 0; i < 28; i++) {
    const service = pick(rng, SERVICES)
    const env = pick(rng, ENVIRONMENTS)
    const cpu = clamp(6 + rng() * 88 - (env === "prod" ? 0 : 8), 0, 98)
    const mem = clamp(8 + rng() * 86 - (env === "prod" ? 0 : 8), 0, 98)
    const idle = clamp(100 - (cpu * 0.65 + mem * 0.35) + rng() * 18, 0, 98)
    const cost = Math.max(12, (service === "RDS" ? 180 : service === "EC2" ? 120 : 70) * (env === "prod" ? 1 : env === "staging" ? 0.45 : 0.25) * (0.65 + rng()))
    const recommend =
      idle >= 75 ? "Stop or scale down. Consider scheduling or autoscaling." : idle >= 55 ? "Review rightsizing. Consider smaller class." : undefined
    out.push({
      id: stableId("res", [service, env, String(i)]),
      name: `${service.toLowerCase()}-${env}-${String(i).padStart(2, "0")}`,
      service,
      resourceType: service === "RDS" ? "database" : service === "S3" ? "storage" : "compute",
      region: pick(rng, REGIONS),
      environment: env,
      team: pick(rng, TEAMS),
      cost: Number(cost.toFixed(2)),
      cpuUtilization: Number(cpu.toFixed(1)),
      memoryUtilization: Number(mem.toFixed(1)),
      idlePercentage: Number(idle.toFixed(1)),
      recommendation: recommend,
      relatedExecutionId: rng() < 0.4 ? stableId("exec", [service, env, String(i)]) : undefined,
    })
  }
  return out.sort((a, b) => b.idlePercentage - a.idlePercentage)
}

export function buildExplorerTable(records: CostRecord[]): ExplorerRow[] {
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
      utilizationPct: Number((v.util / v.n).toFixed(1)),
    })
  }
  return rows.sort((a, b) => b.totalCost - a.totalCost)
}

export function defaultDateRange() {
  const now = new Date()
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const from = addDays(to, -29)
  return { from: isoDate(from), to: isoDate(to), period: isoMonth(to) }
}

