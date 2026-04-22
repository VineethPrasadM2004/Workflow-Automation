import type { FastifyInstance } from "fastify"
import { z } from "zod"
import { edgeSchema, nodeSchema } from "./shared.js"

export async function registerTemplateRoutes(app: FastifyInstance) {
  // --- Template APIs ---
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const prisma = app.prisma as any
  app.get("/api/templates", async () => {
    let templates = await prisma.workflowTemplate.findMany({
      orderBy: { updatedAt: "desc" },
    })
    if (templates.length === 0) {
      const { getStarterTemplatesWithIds } = await import("../seed-templates.js")
      const starterTemplates = getStarterTemplatesWithIds(String(Date.now()))
      for (const t of starterTemplates) {
        await prisma.workflowTemplate.create({
          data: {
            name: t.name,
            description: t.description,
            category: t.category,
            tags: t.tags,
            nodes: t.nodes as object,
            edges: t.edges as object,
          },
        })
      }
      templates = await prisma.workflowTemplate.findMany({
        orderBy: { updatedAt: "desc" },
      })
    }
    return { data: templates }
  })

  app.post(
    "/api/templates",
    {
      schema: {
        body: z.object({
          name: z.string().min(1),
          description: z.string().optional(),
          category: z.string().optional(),
          tags: z.array(z.string()).optional(),
          nodes: z.array(nodeSchema),
          edges: z.array(edgeSchema),
        }),
      },
    },
    async (request, reply) => {
      const body = request.body as {
        name: string
        description?: string
        category?: string
        tags?: string[]
        nodes: unknown[]
        edges: unknown[]
      }
      const template = await prisma.workflowTemplate.create({
        data: {
          name: body.name,
          description: body.description,
          category: body.category,
          tags: body.tags ?? [],
          nodes: body.nodes as object,
          edges: body.edges as object,
        },
      })
      return reply.code(201).send({ data: template })
    }
  )

  app.post(
    "/api/templates/from-workflow",
    {
      schema: {
        body: z.object({
          workflowId: z.string(),
          templateName: z.string().min(1),
          templateDescription: z.string().optional(),
          templateCategory: z.string().optional(),
        }),
      },
    },
    async (request, reply) => {
      const { workflowId, templateName, templateDescription, templateCategory } = request.body as {
        workflowId: string
        templateName: string
        templateDescription?: string
        templateCategory?: string
      }
      const workflow = await app.prisma.workflow.findUnique({
        where: { id: workflowId },
        include: { versions: { orderBy: { version: "desc" }, take: 1 } },
      })
      if (!workflow) return reply.code(404).send({ error: "Workflow not found" })
      const v = workflow.versions[0] as { nodes: unknown; edges: unknown } | undefined
      const template = await prisma.workflowTemplate.create({
        data: {
          name: templateName,
          description: templateDescription ?? workflow.description,
          category: templateCategory ?? workflow.category ?? undefined,
          tags: workflow.tags,
          nodes: v?.nodes ?? [],
          edges: v?.edges ?? [],
        },
      })
      return reply.code(201).send({ data: template })
    }
  )

  app.post(
    "/api/workflows/from-template",
    {
      schema: {
        body: z.object({
          templateId: z.string(),
          name: z.string().min(1),
          key: z.string().min(1).regex(/^[a-z0-9-]+$/).optional(),
        }),
      },
    },
    async (request, reply) => {
      const body = request.body as { templateId: string; name: string; key?: string }
      const template = await prisma.workflowTemplate.findUnique({
        where: { id: body.templateId },
      })
      if (!template) return reply.code(404).send({ error: "Template not found" })
      const key = body.key ?? `workflow-${Date.now()}`
      const existing = await app.prisma.workflow.findUnique({ where: { key } })
      if (existing) return reply.code(409).send({ error: "Workflow key already exists" })

      const workflow = await app.prisma.workflow.create({
        data: {
          name: body.name,
          key,
          description: template.description,
          category: template.category,
          tags: template.tags,
          nodes: template.nodes as object,
          edges: template.edges as object,
        } as any,
      })
      return reply.code(201).send({ data: workflow })
    }
  )
}

