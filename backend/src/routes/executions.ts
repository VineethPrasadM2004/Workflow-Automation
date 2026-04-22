import type { FastifyInstance } from "fastify"
import { z } from "zod"
import { requireRole } from "../features/auth/auth.js"
import { runExecutionSync } from "../features/executions/execution-engine.js"

export async function registerExecutionRoutes(app: FastifyInstance) {
  // -----------------------------
  // Executions (Runtime observability)
  // -----------------------------

  const executionRunBodySchema = z.object({
    triggerType: z.enum(["manual", "webhook", "schedule"]).optional(),
    triggerPayload: z.record(z.string(), z.unknown()).optional(),
  })

  app.post<{ Params: { id: string } }>(
    "/api/workflows/:id/run",
    {
      schema: {
        body: executionRunBodySchema,
      },
    },
    async (request, reply) => {
      const prisma = app.prisma as any
      const workflowId = request.params.id

      const workflow = await prisma.workflow.findUnique({
        where: { id: workflowId },
      })
      if (!workflow) return reply.code(404).send({ error: "Workflow not found" })

      const body = request.body as z.infer<typeof executionRunBodySchema>
      const triggerType = body.triggerType ?? "manual"
      const triggerPayload = body.triggerPayload ?? {}

      const created = await prisma.workflowExecution.create({
        data: {
          workflowId,
          workflowVersionId: null,
          status: "queued",
          triggerType,
          triggerPayload,
          nodesSnapshot: workflow.nodes ?? [],
          edgesSnapshot: workflow.edges ?? [],
          retryCount: 0,
          errorMessage: null,
        },
      })

      // Synchronous MVP run: write node executions + logs, then update status.
      await runExecutionSync({
        prisma,
        executionId: created.id,
        nodesSnapshot: created.nodesSnapshot ?? workflow.nodes ?? [],
        edgesSnapshot: created.edgesSnapshot ?? workflow.edges ?? [],
        triggerPayload,
      })

      const execution = await prisma.workflowExecution.findUnique({
        where: { id: created.id },
        include: {
          nodeExecutions: { orderBy: { startedAt: "asc" } },
          executionLogs: { orderBy: { timestamp: "asc" } },
        },
      })

      return { data: execution }
    }
  )

  app.get(
    "/api/executions",
    {
      schema: {
        querystring: z
          .object({
            status: z.string().optional(),
            workflowId: z.string().optional(),
            q: z.string().optional(),
            page: z.coerce.number().optional(),
            pageSize: z.coerce.number().optional(),
          })
          .optional(),
      },
    },
    async (request, reply) => {
      await requireRole(["admin", "engineer"])(request as any, reply as any)
      if (reply.sent) return
      const prisma = app.prisma as any
      const { status, workflowId, q } = (request.query ?? {}) as any
      const page = Number((request.query as any)?.page ?? 1) || 1
      const pageSize = Number((request.query as any)?.pageSize ?? 20) || 20
      const skip = (page - 1) * pageSize

      const where: any = {}
      if (status) where.status = status
      if (workflowId) where.workflowId = workflowId

      // Fetch + optionally filter by search query in-memory for MVP.
      const executions = await prisma.workflowExecution.findMany({
        where,
        orderBy: { startedAt: "desc" },
        skip,
        take: pageSize,
        include: {
          workflow: { select: { id: true, name: true } },
        },
      })

      const normalizedQ = String(q ?? "").trim().toLowerCase()
      const filtered = normalizedQ
        ? executions.filter(
            (e: any) =>
              String(e.id).toLowerCase().includes(normalizedQ) ||
              String(e.workflow?.name ?? "").toLowerCase().includes(normalizedQ)
          )
        : executions

      return {
        data: {
          items: filtered.map((e: any) => ({
            id: e.id,
            workflowId: e.workflowId,
            workflow: e.workflow?.name ?? "Unknown Workflow",
            version: e.workflowVersionId ?? null,
            triggerType: e.triggerType,
            status: e.status,
            startedAt: e.startedAt,
            endedAt: e.endedAt,
            retryCount: e.retryCount ?? 0,
            triggerPayload: e.triggerPayload ?? {},
          })),
        },
      }
    }
  )

  app.get<{ Params: { id: string } }>("/api/executions/:id", async (request, reply) => {
    await requireRole(["admin", "engineer"])(request as any, reply as any)
    if (reply.sent) return
    const prisma = app.prisma as any
    const execution = await prisma.workflowExecution.findUnique({
      where: { id: request.params.id },
      include: {
        nodeExecutions: { orderBy: { startedAt: "asc" } },
        executionLogs: { orderBy: { timestamp: "asc" } },
        workflow: { select: { id: true, name: true } },
      },
    })

    if (!execution) return reply.code(404).send({ error: "Execution not found" })

    return {
      data: {
        execution: {
          id: execution.id,
          workflowId: execution.workflowId,
          workflow: execution.workflow?.name ?? "Unknown Workflow",
          workflowVersionId: execution.workflowVersionId,
          triggerType: execution.triggerType,
          triggerPayload: execution.triggerPayload ?? {},
          status: execution.status,
          startedAt: execution.startedAt,
          endedAt: execution.endedAt,
          retryCount: execution.retryCount ?? 0,
          errorMessage: execution.errorMessage ?? null,
          nodesSnapshot: execution.nodesSnapshot ?? [],
          edgesSnapshot: execution.edgesSnapshot ?? [],
        },
        nodeExecutions: execution.nodeExecutions ?? [],
        executionLogs: execution.executionLogs ?? [],
      },
    }
  })
}

