import type { FastifyInstance } from "fastify"
import { z } from "zod"
import { requireRole } from "../features/auth/auth.js"
import { finopsClampRange, finopsGetMeta } from "../features/finops/queries.js"
import { enrichRecommendation, explainAnomaly } from "../features/finops/ai-client.js"
import { runExecutionSync } from "../features/executions/execution-engine.js"

export async function registerFinopsRoutes(app: FastifyInstance) {
  // -----------------------------
  // FinOps
  // -----------------------------

  app.get("/api/finops/meta", async (request, reply) => {
    await requireRole(["admin", "finops_analyst"])(request as any, reply as any)
    if (reply.sent) return
    const range = await finopsGetMeta(app.prisma as any)
    const seed = Number(process.env.FINOPS_DATASET_SEED ?? 20260331)
    return { data: { seed, range } }
  })

  app.get(
    "/api/finops/summary",
    {
      schema: {
        querystring: z
          .object({
            period: z.string().optional(),
          })
          .optional(),
      },
    },
    async (request, reply) => {
      await requireRole(["admin", "finops_analyst"])(request as any, reply as any)
      if (reply.sent) return
      const prisma = app.prisma as any
      const meta = await finopsGetMeta(prisma)
      const period = (request.query as any)?.period ?? meta.period

      const from = new Date(`${meta.from}T00:00:00.000Z`)
      const to = new Date(`${meta.to}T23:59:59.999Z`)

      const agg = await prisma.finOpsCostRecord.aggregate({
        where: { date: { gte: from, lte: to } },
        _sum: { cost: true },
        _count: { service: true },
      })

      const services = await prisma.finOpsCostRecord.findMany({
        where: { date: { gte: from, lte: to } },
        distinct: ["service"],
        select: { service: true },
      })

      const idleCount = await prisma.finOpsResourceInsight.count({
        where: { idlePercentage: { gte: 65 }, environment: "prod" },
      })

      const anomalyCount = await prisma.finOpsAnomaly.count({
        where: { occurredAt: { gte: from, lte: to } },
      })

      const estimatedSavingsAgg = await prisma.finOpsRecommendation.aggregate({
        _sum: { estimatedSavings: true },
      })

      const costChangePct = 9.4 // stable demo metric; replace with real period comparison later

      return {
        data: {
          period,
          totalMonthlySpend: Math.round(Number(agg._sum.cost ?? 0)),
          costChangePct,
          activeServicesCount: services.length,
          idleResourceCount: idleCount,
          anomalyCount,
          estimatedSavings: Math.round(Number(estimatedSavingsAgg._sum.estimatedSavings ?? 0)),
        },
      }
    }
  )

  app.get(
    "/api/finops/timeseries",
    {
      schema: {
        querystring: z
          .object({
            from: z.string().optional(),
            to: z.string().optional(),
            service: z.string().optional(),
            environment: z.string().optional(),
            team: z.string().optional(),
          })
          .optional(),
      },
    },
    async (request, reply) => {
      await requireRole(["admin", "finops_analyst"])(request as any, reply as any)
      if (reply.sent) return
      const prisma = app.prisma as any
      const meta = await finopsGetMeta(prisma)
      const { from, to } = finopsClampRange(meta, request.query as any)

      const fromD = new Date(`${from}T00:00:00.000Z`)
      const toD = new Date(`${to}T23:59:59.999Z`)
      const q = (request.query ?? {}) as any

      const rows = await prisma.finOpsCostRecord.groupBy({
        by: ["date"],
        where: {
          date: { gte: fromD, lte: toD },
          ...(q.service ? { service: q.service } : {}),
          ...(q.environment ? { environment: q.environment } : {}),
          ...(q.team ? { team: q.team } : {}),
        },
        _sum: { cost: true },
        orderBy: { date: "asc" },
      })

      return {
        data: rows.map((r: any) => ({
          date: r.date.toISOString().slice(0, 10),
          actual: Number((r._sum.cost ?? 0).toFixed(2)),
        })),
      }
    }
  )

  app.get(
    "/api/finops/breakdown",
    {
      schema: {
        querystring: z
          .object({
            from: z.string().optional(),
            to: z.string().optional(),
            view: z.enum(["service", "environment", "utilization"]).optional(),
            service: z.string().optional(),
            environment: z.string().optional(),
            team: z.string().optional(),
          })
          .optional(),
      },
    },
    async (request) => {
      const prisma = app.prisma as any
      const meta = await finopsGetMeta(prisma)
      const { from, to } = finopsClampRange(meta, request.query as any)
      const q = (request.query ?? {}) as any
      const view = q.view ?? "service"

      const fromD = new Date(`${from}T00:00:00.000Z`)
      const toD = new Date(`${to}T23:59:59.999Z`)

      if (view === "utilization") {
        const rows = await prisma.finOpsCostRecord.groupBy({
          by: ["service"],
          where: {
            date: { gte: fromD, lte: toD },
            ...(q.service ? { service: q.service } : {}),
            ...(q.environment ? { environment: q.environment } : {}),
            ...(q.team ? { team: q.team } : {}),
          },
          _sum: { cost: true, cpuUtilization: true, memoryUtilization: true },
          _count: { service: true },
        })
        return {
          data: rows
            .map((r: any) => ({
              key: r.service,
              cost: Math.round(Number(r._sum.cost ?? 0)),
              utilization: Number(
                (
                  ((Number(r._sum.cpuUtilization ?? 0) + Number(r._sum.memoryUtilization ?? 0)) / 2) /
                  Math.max(1, Number(r._count.service ?? 1))
                ).toFixed(1)
              ),
            }))
            .sort((a: any, b: any) => b.cost - a.cost),
        }
      }

      const groupKey = view === "environment" ? "environment" : "service"
      const rows = await prisma.finOpsCostRecord.groupBy({
        by: [groupKey],
        where: {
          date: { gte: fromD, lte: toD },
          ...(q.service ? { service: q.service } : {}),
          ...(q.environment ? { environment: q.environment } : {}),
          ...(q.team ? { team: q.team } : {}),
        },
        _sum: { cost: true },
      })

      return {
        data: rows
          .map((r: any) => ({ key: r[groupKey], cost: Math.round(Number(r._sum.cost ?? 0)) }))
          .sort((a: any, b: any) => b.cost - a.cost),
      }
    }
  )

  app.get(
    "/api/finops/explorer",
    {
      schema: {
        querystring: z
          .object({
            from: z.string().optional(),
            to: z.string().optional(),
            service: z.string().optional(),
            environment: z.string().optional(),
            team: z.string().optional(),
          })
          .optional(),
      },
    },
    async (request) => {
      const prisma = app.prisma as any
      const meta = await finopsGetMeta(prisma)
      const { from, to } = finopsClampRange(meta, request.query as any)
      const q = (request.query ?? {}) as any
      const fromD = new Date(`${from}T00:00:00.000Z`)
      const toD = new Date(`${to}T23:59:59.999Z`)

      const seriesRows = await prisma.finOpsCostRecord.groupBy({
        by: ["date"],
        where: {
          date: { gte: fromD, lte: toD },
          ...(q.service ? { service: q.service } : {}),
          ...(q.environment ? { environment: q.environment } : {}),
          ...(q.team ? { team: q.team } : {}),
        },
        _sum: { cost: true },
        orderBy: { date: "asc" },
      })

      const serviceRows = await prisma.finOpsCostRecord.groupBy({
        by: ["service"],
        where: {
          date: { gte: fromD, lte: toD },
          ...(q.service ? { service: q.service } : {}),
          ...(q.environment ? { environment: q.environment } : {}),
          ...(q.team ? { team: q.team } : {}),
        },
        _sum: { cost: true, cpuUtilization: true, memoryUtilization: true },
        _count: { service: true },
      })

      const rows = serviceRows
        .map((r: any) => {
          const util =
            ((Number(r._sum.cpuUtilization ?? 0) + Number(r._sum.memoryUtilization ?? 0)) / 2) /
            Math.max(1, Number(r._count.service ?? 1))
          return {
            service: r.service,
            totalCost: Math.round(Number(r._sum.cost ?? 0)),
            avgDailyCost: Math.round(Number(r._sum.cost ?? 0) / 30),
            growthPct: 0,
            utilizationPct: Number(util.toFixed(1)),
          }
        })
        .sort((a: any, b: any) => b.totalCost - a.totalCost)

      return {
        data: {
          series: seriesRows.map((r: any) => ({
            date: r.date.toISOString().slice(0, 10),
            actual: Number((r._sum.cost ?? 0).toFixed(2)),
          })),
          rows,
        },
      }
    }
  )

  app.get(
    "/api/finops/anomalies",
    {
      schema: {
        querystring: z
          .object({
            severity: z.enum(["low", "medium", "high"]).optional(),
            service: z.string().optional(),
            limit: z.coerce.number().optional(),
          })
          .optional(),
      },
    },
    async (request) => {
      const prisma = app.prisma as any
      const q = (request.query ?? {}) as any
      const limit = Number(q.limit ?? 25)
      const rows = await prisma.finOpsAnomaly.findMany({
        where: {
          ...(q.service ? { service: q.service } : {}),
          ...(q.severity ? { severity: q.severity } : {}),
        },
        orderBy: { occurredAt: "desc" },
        take: limit,
      })
      return {
        data: rows.map((a: any) => ({
          id: a.id,
          service: a.service,
          date: a.occurredAt.toISOString(),
          anomalyScore: a.anomalyScore,
          severity: a.severity,
          expectedCost: a.expectedCost,
          actualCost: a.actualCost,
          explanation: a.explanation,
          relatedExecutionId: a.relatedExecutionId ?? undefined,
          environment: a.environment ?? undefined,
          team: a.team ?? undefined,
        })),
      }
    }
  )

  app.post<{ Params: { id: string } }>(
    "/api/finops/anomalies/:id/generate-explanation",
    async (request, reply) => {
      await requireRole(["admin", "finops_analyst"])(request as any, reply as any)
      if (reply.sent) return
      const prisma = app.prisma as any
      const anomaly = await prisma.finOpsAnomaly.findUnique({ where: { id: request.params.id } })
      if (!anomaly) return reply.code(404).send({ error: "Anomaly not found" })

      let correlated: any[] = []
      if (anomaly.relatedExecutionId) {
        const exec = await prisma.workflowExecution.findUnique({
          where: { id: anomaly.relatedExecutionId },
          include: { workflow: { select: { name: true } } },
        })
        if (exec) {
          correlated = [
            {
              id: exec.id,
              startedAt: exec.startedAt?.toISOString?.() ?? null,
              status: exec.status ?? null,
              workflowName: exec.workflow?.name ?? null,
            },
          ]
        }
      }

      const ai = await explainAnomaly({
        service: anomaly.service,
        occurredAt: anomaly.occurredAt.toISOString(),
        severity: anomaly.severity,
        expectedCost: anomaly.expectedCost,
        actualCost: anomaly.actualCost,
        environment: anomaly.environment ?? null,
        team: anomaly.team ?? null,
        correlatedExecutions: correlated,
      } as any)

      const updated = await prisma.finOpsAnomaly.update({
        where: { id: anomaly.id },
        data: { explanation: ai.explanation },
      })

      return {
        data: {
          id: updated.id,
          explanation: updated.explanation,
          ai: ai,
        },
      }
    }
  )

  app.get(
    "/api/finops/recommendations",
    {
      schema: {
        querystring: z
          .object({
            limit: z.coerce.number().optional(),
          })
          .optional(),
      },
    },
    async (request, reply) => {
      await requireRole(["admin", "finops_analyst"])(request as any, reply as any)
      if (reply.sent) return
      const prisma = app.prisma as any
      const limit = Number((request.query as any)?.limit ?? 20)
      const rows = await prisma.finOpsRecommendation.findMany({
        orderBy: [{ priority: "asc" }, { estimatedSavings: "desc" }],
        take: limit,
      })
      return {
        data: rows.map((r: any) => ({
          id: r.id,
          type: r.type,
          title: r.title,
          message: r.message,
          service: r.service,
          priority: r.priority,
          estimatedSavings: r.estimatedSavings,
          relatedResourceId: r.relatedResourceId ?? undefined,
          relatedExecutionId: r.relatedExecutionId ?? undefined,
          details: r.details ?? undefined,
        })),
      }
    }
  )

  app.post<{ Params: { id: string } }>(
    "/api/finops/recommendations/:id/generate-details",
    async (request, reply) => {
      await requireRole(["admin", "finops_analyst"])(request as any, reply as any)
      if (reply.sent) return
      const prisma = app.prisma as any
      const rec = await prisma.finOpsRecommendation.findUnique({ where: { id: request.params.id } })
      if (!rec) return reply.code(404).send({ error: "Recommendation not found" })

      let relatedExecution: any = null
      if (rec.relatedExecutionId) {
        const exec = await prisma.workflowExecution.findUnique({
          where: { id: rec.relatedExecutionId },
          include: { workflow: { select: { name: true } } },
        })
        if (exec) {
          relatedExecution = {
            id: exec.id,
            startedAt: exec.startedAt?.toISOString?.() ?? null,
            status: exec.status ?? null,
            workflowName: exec.workflow?.name ?? null,
          }
        }
      }

      const ai = await enrichRecommendation({
        type: rec.type,
        title: rec.title,
        message: rec.message,
        service: rec.service,
        priority: rec.priority,
        estimatedSavings: rec.estimatedSavings,
        relatedExecution,
      } as any)

      const nextDetails = {
        ...(rec.details ?? {}),
        ai: {
          ...ai,
          generatedAt: new Date().toISOString(),
        },
      }

      const updated = await prisma.finOpsRecommendation.update({
        where: { id: rec.id },
        data: { details: nextDetails },
      })

      return {
        data: {
          id: updated.id,
          details: updated.details,
          ai,
        },
      }
    }
  )

  app.get(
    "/api/finops/forecast",
    {
      schema: {
        querystring: z
          .object({
            period: z.string().optional(),
            services: z.string().optional(),
          })
          .optional(),
      },
    },
    async (request, reply) => {
      await requireRole(["admin", "finops_analyst"])(request as any, reply as any)
      if (reply.sent) return
      const prisma = app.prisma as any
      const meta = await finopsGetMeta(prisma)
      const period = (request.query as any)?.period ?? meta.period
      const services = String((request.query as any)?.services ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)

      const rows = await prisma.finOpsForecast.findMany({
        where: {
          period: { gte: period },
          ...(services.length > 0 ? { service: { in: services } } : {}),
        },
        orderBy: [{ period: "asc" }, { service: "asc" }],
      })
      return {
        data: rows.map((f: any) => ({
          service: f.service,
          period: f.period,
          predictedCost: f.predictedCost,
          confidence: f.confidence,
        })),
      }
    }
  )

  app.get(
    "/api/finops/resources",
    {
      schema: {
        querystring: z
          .object({
            environment: z.string().optional(),
            team: z.string().optional(),
            limit: z.coerce.number().optional(),
          })
          .optional(),
      },
    },
    async (request) => {
      const prisma = app.prisma as any
      const q = (request.query ?? {}) as any
      const limit = Number(q.limit ?? 50)
      const rows = await prisma.finOpsResourceInsight.findMany({
        where: {
          ...(q.environment ? { environment: q.environment } : {}),
          ...(q.team ? { team: q.team } : {}),
        },
        orderBy: { idlePercentage: "desc" },
        take: limit,
      })
      return {
        data: rows.map((r: any) => ({
          id: r.id,
          name: r.name,
          service: r.service,
          resourceType: r.resourceType,
          region: r.region,
          environment: r.environment,
          team: r.team,
          cost: r.cost,
          cpuUtilization: r.cpuUtilization,
          memoryUtilization: r.memoryUtilization,
          idlePercentage: r.idlePercentage,
          recommendation: r.recommendation ?? undefined,
          relatedExecutionId: r.relatedExecutionId ?? undefined,
        })),
      }
    }
  )

  // Rerun execution from FinOps tab
  app.post<{ Params: { id: string } }>("/api/finops/executions/:id/rerun", async (request, reply) => {
    await requireRole(["admin", "finops_analyst"])(request as any, reply as any)
    if (reply.sent) return
    const prisma = app.prisma as any
    const prev = await prisma.workflowExecution.findUnique({
      where: { id: request.params.id },
    })
    if (!prev) return reply.code(404).send({ error: "Execution not found" })
    const created = await prisma.workflowExecution.create({
      data: {
        workflowId: prev.workflowId,
        workflowVersionId: prev.workflowVersionId ?? null,
        status: "queued",
        triggerType: prev.triggerType ?? "manual",
        triggerPayload: prev.triggerPayload ?? {},
        nodesSnapshot: prev.nodesSnapshot ?? [],
        edgesSnapshot: prev.edgesSnapshot ?? [],
        retryCount: 0,
        errorMessage: null,
      },
    })

    await runExecutionSync({
      prisma,
      executionId: created.id,
      nodesSnapshot: created.nodesSnapshot ?? prev.nodesSnapshot ?? [],
      edgesSnapshot: created.edgesSnapshot ?? prev.edgesSnapshot ?? [],
      triggerPayload: created.triggerPayload ?? prev.triggerPayload ?? {},
    })

    return { data: { executionId: created.id } }
  })
}

