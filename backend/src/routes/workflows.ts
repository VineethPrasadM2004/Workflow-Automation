import type { FastifyInstance } from "fastify"
import { z } from "zod"
import { validateWorkflow } from "../features/workflows/validation.js"
import { renderWorkflowPdfFromFrontend } from "../features/pdf/render.js"
import { getPdfObject, putPdfObject } from "../features/pdf/storage.js"
import { getSession, requireRole } from "../features/auth/auth.js"
import { edgeSchema, nodeSchema, normalizeDiagramType, workflowMetadataSchema } from "./shared.js"

export async function registerWorkflowRoutes(app: FastifyInstance) {
  app.get("/api/workflows", async (request, reply) => {
    await requireRole(["admin", "engineer"])(request as any, reply as any)
    if (reply.sent) return
    const workflows = await app.prisma.workflow.findMany({
      orderBy: { updatedAt: "desc" },
    })
    return { data: workflows }
  })

  app.get<{ Params: { id: string } }>("/api/workflows/:id", async (request, reply) => {
    // Normal interactive calls use the session cookie.
    // PDF export/print runs in a headless browser context where SameSite cookies may not be present,
    // so allow an ephemeral JWT token via query string as a fallback (same pattern as /api/me/avatar).
    const token = typeof (request.query as any)?.token === "string" ? String((request.query as any).token) : ""
    let session = await getSession(request as any)
    if (!session && token) {
      try {
        const claims = (app.jwt as any).verify(token) as any
        session = {
          sub: String(claims?.sub ?? ""),
          email: String(claims?.email ?? ""),
          role: String(claims?.role ?? "") as any,
          name: typeof claims?.name === "string" ? claims.name : undefined,
        }
      } catch {
        // ignore invalid tokens
      }
    }
    if (!session) return reply.code(401).send({ error: "UNAUTHENTICATED", message: "Please sign in." })
    if (!["admin", "engineer"].includes(session.role as any)) {
      return reply.code(403).send({ error: "FORBIDDEN", message: "You do not have access to this resource." })
    }
    const workflow = await app.prisma.workflow.findUnique({
      where: { id: request.params.id },
    })
    if (!workflow) return reply.code(404).send({ error: "Workflow not found" })
    return { data: { ...workflow, diagramType: normalizeDiagramType((workflow as any).diagramType) } }
  })

  app.post(
    "/api/workflows",
    {
      schema: {
        body: workflowMetadataSchema.extend({ key: z.string().optional() }),
      },
    },
    async (request, reply) => {
      await requireRole(["admin", "engineer"])(request as any, reply as any)
      if (reply.sent) return
      const body = request.body as z.infer<typeof workflowMetadataSchema> & { key?: string }
      const key = body.key ?? `workflow-${Date.now()}`
      const existing = await app.prisma.workflow.findUnique({ where: { key } })
      if (existing) return reply.code(409).send({ error: "Workflow key already exists" })

      const workflow = await app.prisma.workflow.create({
        data: {
          name: body.name,
          key,
          description: body.description,
          category: body.category,
          tags: body.tags ?? [],
          diagramType: normalizeDiagramType((body as any).diagramType ?? "architecture_system"),
          nodes: [],
          edges: [],
        } as any,
      })
      return reply.code(201).send({ data: workflow })
    }
  )

  app.patch<{ Params: { id: string } }>(
    "/api/workflows/:id",
    {
      schema: {
        body: workflowMetadataSchema.partial(),
      },
    },
    async (request, reply) => {
      await requireRole(["admin", "engineer"])(request as any, reply as any)
      if (reply.sent) return
      const workflow = await app.prisma.workflow.update({
        where: { id: request.params.id },
        data: request.body as Record<string, unknown>,
      })
      return { data: workflow }
    }
  )

  app.delete<{ Params: { id: string } }>("/api/workflows/:id", async (request, reply) => {
    await requireRole(["admin", "engineer"])(request as any, reply as any)
    if (reply.sent) return
    await app.prisma.workflow.delete({ where: { id: request.params.id } })
    return reply.code(204).send()
  })

  app.post<{ Params: { id: string } }>(
    "/api/workflows/:id/save",
    {
      schema: {
        body: z.object({
          nodes: z.array(nodeSchema),
          edges: z.array(edgeSchema),
          diagramType: z.enum(["architecture_system", "class_uml", "domain_class_diagram", "database_schema"]).optional(),
          name: z.string().min(1).optional(),
          description: z.string().optional(),
          category: z.string().optional(),
          tags: z.array(z.string()).optional(),
        }),
      },
    },
    async (request, reply) => {
      await requireRole(["admin", "engineer"])(request as any, reply as any)
      if (reply.sent) return
      const { nodes, edges, diagramType, name, description, category, tags } = request.body as {
        nodes: unknown[]
        edges: unknown[]
        diagramType?: string
        name?: string
        description?: string
        category?: string
        tags?: string[]
      }
      const workflow = await app.prisma.workflow.findUnique({ where: { id: request.params.id } })
      if (!workflow) return reply.code(404).send({ error: "Workflow not found" })
      const saved = await app.prisma.workflow.update({
        where: { id: request.params.id },
        data: {
          nodes: nodes as object,
          edges: edges as object,
          ...(diagramType ? { diagramType: normalizeDiagramType(diagramType) } : {}),
          ...(name ? { name } : {}),
          ...(description !== undefined ? { description } : {}),
          ...(category !== undefined ? { category } : {}),
          ...(tags !== undefined ? { tags } : {}),
        } as any,
      })
      return { data: saved }
    }
  )

  app.post<{ Params: { id: string } }>(
    "/api/workflows/:id/validate",
    {
      schema: {
        body: z.object({
          nodes: z.array(nodeSchema),
          edges: z.array(edgeSchema),
        }),
      },
    },
    async (request, reply) => {
      await requireRole(["admin", "engineer"])(request as any, reply as any)
      if (reply.sent) return
      const { nodes, edges } = request.body as { nodes: { id: string; type: string }[]; edges: { source: string; target: string }[] }
      const result = validateWorkflow(nodes as Parameters<typeof validateWorkflow>[0], edges as Parameters<typeof validateWorkflow>[1])
      return { data: result }
    }
  )

  app.post<{ Params: { id: string } }>(
    "/api/workflows/:id/export-pdf",
    {
      schema: {
        body: z.any().optional(),
      },
    },
    async (request, reply) => {
      await requireRole(["admin", "engineer"])(request as any, reply as any)
      if (reply.sent) return
      try {
        const workflow = await app.prisma.workflow.findUnique({ where: { id: request.params.id } })
        if (!workflow) return reply.code(404).send({ error: "Workflow not found" })

        const session = await getSession(request as any)
        if (!session) return reply.code(401).send({ error: "UNAUTHENTICATED", message: "Please sign in." })
        const token = await reply.jwtSign({ sub: session.sub, role: session.role, email: session.email, name: session.name }, { expiresIn: "5m" })
        const pdf = await renderWorkflowPdfFromFrontend(request.params.id, { token })
        const ts = new Date().toISOString().replace(/[:.]/g, "-")
        const key = `pdf/workflows/${request.params.id}/${ts}.pdf`
        await putPdfObject(key, pdf)

        await app.prisma.workflow.update({
          where: { id: request.params.id },
          data: { pdfObjectKey: key, pdfUpdatedAt: new Date() } as any,
        })

        return { data: { key } }
      } catch (e) {
        request.log.error(e, "export-pdf failed")
        return reply.code(500).send({ error: (e as Error)?.message ?? "Export failed" })
      }
    }
  )

  app.get<{ Params: { id: string } }>("/api/workflows/:id/pdf", async (request, reply) => {
    await requireRole(["admin", "engineer"])(request as any, reply as any)
    if (reply.sent) return
    const workflow = await app.prisma.workflow.findUnique({ where: { id: request.params.id } })
    if (!workflow) return reply.code(404).send({ error: "Workflow not found" })
    const key = (workflow as any).pdfObjectKey as string | undefined
    if (!key) return reply.code(404).send({ error: "No PDF exported for this workflow yet" })
    let pdf: Buffer
    try {
      pdf = await getPdfObject(key)
    } catch (e) {
      request.log.error({ err: e, workflowId: request.params.id, key }, "pdf fetch failed")
      return reply.code(404).send({ error: "PDF file is unavailable. Please export PDF again." })
    }
    const safeBase =
      String(workflow.name ?? "workflow")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "") || "workflow"
    const filename = `${safeBase}.pdf`
    reply.header("Content-Type", "application/pdf")
    reply.header("Content-Disposition", `attachment; filename="${filename}"`)
    return reply.send(pdf)
  })

  app.post<{ Params: { id: string } }>(
    "/api/workflows/:id/test-run",
    {
      schema: {
        body: z.object({
          nodes: z.array(nodeSchema),
          edges: z.array(edgeSchema),
          payload: z.record(z.string(), z.unknown()).optional(),
        }),
      },
    },
    async (request, reply) => {
      await requireRole(["admin", "engineer"])(request as any, reply as any)
      if (reply.sent) return
      const { nodes, edges } = request.body as { nodes: unknown[]; edges: unknown[]; payload?: Record<string, unknown> }
      const validation = validateWorkflow(nodes as Parameters<typeof validateWorkflow>[0], edges as Parameters<typeof validateWorkflow>[1])
      if (!validation.valid) {
        return reply.code(400).send({ error: "Validation failed", validation })
      }
      return {
        data: {
          status: "simulated",
          message: "Test run simulated (execution engine not yet implemented)",
          validation: { valid: true },
        },
      }
    }
  )

  app.post(
    "/api/workflows/import",
    {
      schema: {
        body: z.object({
          name: z.string().min(1),
          key: z.string().min(1).regex(/^[a-z0-9-]+$/),
          nodes: z.array(nodeSchema),
          edges: z.array(edgeSchema),
          description: z.string().optional(),
          category: z.string().optional(),
          tags: z.array(z.string()).optional(),
        }),
      },
    },
    async (request, reply) => {
      const body = request.body as z.infer<typeof workflowMetadataSchema> & { nodes: unknown[]; edges: unknown[] }
      const existing = await app.prisma.workflow.findUnique({ where: { key: body.key } })
      if (existing) return reply.code(409).send({ error: "Workflow key already exists" })

      const workflow = await app.prisma.workflow.create({
        data: {
          name: body.name,
          key: body.key,
          description: body.description,
          category: body.category,
          tags: body.tags ?? [],
          nodes: body.nodes as object,
          edges: body.edges as object,
        } as any,
      })
      return reply.code(201).send({ data: workflow })
    }
  )

  app.get<{ Params: { id: string } }>("/api/workflows/:id/export", async (request, reply) => {
    const workflow = await app.prisma.workflow.findUnique({
      where: { id: request.params.id },
    })
    if (!workflow) return reply.code(404).send({ error: "Workflow not found" })
    return {
      data: {
        name: workflow.name,
        key: workflow.key,
        description: workflow.description,
        category: workflow.category,
        tags: workflow.tags,
        nodes: (workflow as any).nodes ?? [],
        edges: (workflow as any).edges ?? [],
      },
    }
  })

  app.post<{ Params: { id: string } }>("/api/workflows/:id/clone", async (request, reply) => {
    const orig = await app.prisma.workflow.findUnique({
      where: { id: request.params.id },
    })
    if (!orig) return reply.code(404).send({ error: "Workflow not found" })
    const newKey = `${orig.key}-copy-${Date.now()}`
    const cloned = await app.prisma.workflow.create({
      data: {
        name: `${orig.name} (Copy)`,
        key: newKey,
        description: orig.description,
        category: orig.category,
        tags: orig.tags,
        nodes: (orig as any).nodes ?? [],
        edges: (orig as any).edges ?? [],
      } as any,
    })
    return reply.code(201).send({ data: cloned })
  })
}

