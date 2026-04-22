import type { PrismaClient } from "@prisma/client"

const SERVICES = ["EC2", "RDS", "S3", "Lambda", "EKS", "ElastiCache", "CloudFront", "OpenSearch"]
const REGIONS = ["us-east-1", "us-west-2", "eu-west-1"]
const TEAMS = ["Platform", "Data", "Security", "Growth", "Core"]
const RESOURCE_TYPES = ["compute", "database", "storage", "network", "cache", "search"]
const ENVIRONMENTS = ["prod", "staging", "dev"] as const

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

function pick<T>(rng: () => number, arr: T[]) {
  return arr[Math.floor(rng() * arr.length)]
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

export function finopsDefaultRange(now = new Date()) {
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const from = addDays(to, -29)
  return { from: isoDate(from), to: isoDate(to), period: isoMonth(to) }
}

export function finopsDefaultRangeForDays(now = new Date(), days = 30) {
  const safeDays = Math.max(1, Math.min(365, Math.floor(days)))
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const from = addDays(to, -(safeDays - 1))
  return { from: isoDate(from), to: isoDate(to), period: isoMonth(to), days: safeDays }
}

export async function seedFinOps(
  prisma: PrismaClient | any,
  seed = 20260331,
  opts?: { days?: number }
) {
  const range = finopsDefaultRangeForDays(new Date(), opts?.days ?? 30)
  const rng = mulberry32(seed)

  const counts = await Promise.all([
    prisma.finOpsCostRecord.count(),
    prisma.finOpsAnomaly.count(),
    prisma.finOpsRecommendation.count(),
    prisma.finOpsForecast.count(),
    prisma.finOpsResourceInsight.count(),
    prisma.finOpsBudget.count(),
  ])

  const [
    costCount,
    anomalyCountExisting,
    recCountExisting,
    forecastCountExisting,
    resourceCountExisting,
    budgetCountExisting,
  ] = counts.map((n: any) => Number(n ?? 0))

  const shouldSeedCosts = costCount === 0
  const shouldSeedAnomalies = anomalyCountExisting === 0
  const shouldSeedRecs = recCountExisting === 0
  const shouldSeedForecast = forecastCountExisting === 0
  const shouldSeedResources = resourceCountExisting === 0
  const shouldSeedBudgets = budgetCountExisting === 0

  if (!shouldSeedCosts && !shouldSeedAnomalies && !shouldSeedRecs && !shouldSeedForecast && !shouldSeedResources && !shouldSeedBudgets) {
    return { skipped: true, range, seed }
  }

  // Pick some real executions to link (optional).
  const execIds = (
    await prisma.workflowExecution.findMany({
      select: { id: true },
      orderBy: { createdAt: "desc" },
      take: 30,
    })
  ).map((e: { id: string }) => e.id)

  const fromD = new Date(`${range.from}T00:00:00.000Z`)
  const toD = new Date(`${range.to}T00:00:00.000Z`)

  if (shouldSeedCosts) {
    const costRecords: any[] = []
    for (let d = new Date(fromD); d <= toD; d = addDays(d, 1)) {
      const dayIndex = Math.floor((d.getTime() - fromD.getTime()) / (24 * 3600 * 1000))
      const season = 1 + 0.12 * Math.sin(dayIndex / 7) + 0.08 * Math.cos(dayIndex / 17)

      for (const env of ENVIRONMENTS) {
        const envMultiplier = env === "prod" ? 1.0 : env === "staging" ? 0.35 : 0.18
        for (const team of TEAMS) {
          const teamMultiplier =
            team === "Platform" ? 1.0 : team === "Core" ? 0.85 : team === "Growth" ? 0.75 : team === "Data" ? 0.7 : 0.55

          for (const svc of SERVICES) {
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
            const spike = rng() < 0.015 ? 1.7 + rng() * 1.2 : 1
            const cost = Math.max(0, base * season * noise * spike)

            const cpu = clamp(18 + rng() * 72 - (svc === "S3" || svc === "CloudFront" ? 10 : 0), 1, 98)
            const mem = clamp(22 + rng() * 65 - (svc === "Lambda" ? 8 : 0), 1, 98)
            const idle = clamp(100 - (cpu * 0.65 + mem * 0.35) + rng() * 12 - (env === "prod" ? 8 : 0), 0, 98)
            const storage = clamp(40 + rng() * 260 + (svc === "S3" ? 260 : 0), 10, 900)

            costRecords.push({
              service: svc,
              date: new Date(`${isoDate(d)}T00:00:00.000Z`),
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

    // Write cost records in chunks.
    for (let i = 0; i < costRecords.length; i += 2000) {
      await prisma.finOpsCostRecord.createMany({ data: costRecords.slice(i, i + 2000) })
    }
  }

  // Anomalies
  if (shouldSeedAnomalies) {
    const anomalies: any[] = []
    const anomalyCount = 18 + Math.floor(rng() * 14)
    for (let i = 0; i < anomalyCount; i++) {
      const svc = pick(rng, SERVICES)
      const d = addDays(fromD, Math.floor(rng() * range.days))
      const sev = rng() < 0.25 ? "high" : rng() < 0.62 ? "medium" : "low"
      const expected = 220 + rng() * 520
      const dev = sev === "high" ? 0.7 + rng() * 0.9 : sev === "medium" ? 0.35 + rng() * 0.55 : 0.18 + rng() * 0.28
      const actual = expected * (1 + dev)
      anomalies.push({
        service: svc,
        occurredAt: new Date(d.getTime() + Math.floor(rng() * 24) * 3600 * 1000),
        anomalyScore: Number((0.55 + rng() * 0.44).toFixed(2)),
        severity: sev,
        expectedCost: Number(expected.toFixed(2)),
        actualCost: Number(actual.toFixed(2)),
        explanation:
          sev === "high"
            ? "Spend spiked sharply vs baseline. Likely scaling event or unexpected traffic. Review deployments and execution-triggered workloads."
            : sev === "medium"
              ? "Spend deviated above expected range. Could be gradual usage increase or noisy batch jobs."
              : "Minor deviation above baseline. Monitor for recurrence.",
        environment: pick(rng, [...ENVIRONMENTS]),
        team: pick(rng, TEAMS),
        relatedExecutionId: execIds.length > 0 && rng() < 0.55 ? pick(rng, execIds) : null,
      })
    }
    await prisma.finOpsAnomaly.createMany({ data: anomalies })
  }

  // Recommendations
  if (shouldSeedRecs) {
    const recommendations = [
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
    ].map((r) => ({
      ...r,
      relatedExecutionId: execIds.length > 0 && rng() < 0.6 ? pick(rng, execIds) : null,
      details: { confidence: Number((0.66 + rng() * 0.28).toFixed(2)), model: "finops-v1" },
    }))
    await prisma.finOpsRecommendation.createMany({ data: recommendations as any })
  }

  // Forecast (4 months)
  if (shouldSeedForecast) {
    const forecast: any[] = []
    const baseDate = new Date(`${range.period}-01T00:00:00.000Z`)
    for (let m = 0; m < 4; m++) {
      const d = new Date(baseDate)
      d.setUTCMonth(d.getUTCMonth() + m)
      const period = isoMonth(d)
      for (const svc of SERVICES.slice(0, 5)) {
        const base = svc === "EC2" ? 7400 : svc === "RDS" ? 3600 : svc === "EKS" ? 2800 : svc === "S3" ? 2100 : 1500
        const growth = 1 + 0.03 * m + (rng() - 0.5) * 0.05
        forecast.push({
          service: svc,
          period,
          predictedCost: Number((base * growth).toFixed(0)),
          confidence: Number((0.62 + rng() * 0.32).toFixed(2)),
        })
      }
    }
    await prisma.finOpsForecast.createMany({ data: forecast })
  }

  // Resources
  if (shouldSeedResources) {
    const resources: any[] = []
    for (let i = 0; i < 40; i++) {
      const service = pick(rng, SERVICES)
      const env = pick(rng, [...ENVIRONMENTS])
      const cpu = clamp(6 + rng() * 88 - (env === "prod" ? 0 : 8), 0, 98)
      const mem = clamp(8 + rng() * 86 - (env === "prod" ? 0 : 8), 0, 98)
      const idle = clamp(100 - (cpu * 0.65 + mem * 0.35) + rng() * 18, 0, 98)
      const cost = Math.max(12, (service === "RDS" ? 180 : service === "EC2" ? 120 : 70) * (env === "prod" ? 1 : env === "staging" ? 0.45 : 0.25) * (0.65 + rng()))
      const recommend =
        idle >= 75 ? "Stop or scale down. Consider scheduling or autoscaling." : idle >= 55 ? "Review rightsizing. Consider smaller class." : null
      resources.push({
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
        relatedExecutionId: execIds.length > 0 && rng() < 0.4 ? pick(rng, execIds) : null,
      })
    }
    await prisma.finOpsResourceInsight.createMany({ data: resources as any })
  }

  // Budgets
  if (shouldSeedBudgets) {
    const budgets: any[] = []
    for (const env of ENVIRONMENTS) {
      for (const team of TEAMS.slice(0, 4)) {
        const limit = env === "prod" ? 16000 + Math.floor(rng() * 6000) : env === "staging" ? 5000 + Math.floor(rng() * 2000) : 2500 + Math.floor(rng() * 1400)
        const current = Math.floor(limit * (0.55 + rng() * 0.5))
        const predicted = Math.floor(current * (1.03 + rng() * 0.12))
        budgets.push({
          name: `${team} (${env})`,
          team,
          environment: env,
          period: range.period,
          limit,
          current,
          predictedEndOfMonth: predicted,
        })
      }
    }
    await prisma.finOpsBudget.createMany({ data: budgets as any })
  }

  return {
    skipped: false,
    range,
    seed,
    seeded: {
      costRecords: shouldSeedCosts,
      anomalies: shouldSeedAnomalies,
      recommendations: shouldSeedRecs,
      forecast: shouldSeedForecast,
      resources: shouldSeedResources,
      budgets: shouldSeedBudgets,
    },
  }
}

