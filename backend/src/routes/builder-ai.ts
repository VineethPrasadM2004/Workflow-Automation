import type { FastifyInstance } from "fastify"
import { z } from "zod"
import { requireRole } from "../features/auth/auth.js"
import {
  promptBuilderOptionsWithHeaders,
  generateBuilderFinalWithHeaders,
  AiServiceHttpError,
} from "../features/builder/ai-client.js"
import { layoutCenterTopToBottom } from "../features/builder/layout.js"
import { normalizeDiagramType } from "./shared.js"

export async function registerBuilderAiRoutes(app: FastifyInstance) {
  // -----------------------------
  // Builder AI (Gemini 2.5 Flash)
  // -----------------------------

  app.post(
    "/api/builder/ai/prompt-options",
    {
      schema: {
        body: z.object({
          userIntent: z.string().min(1),
          diagramType: z.enum(["architecture_system", "class_uml", "domain_class_diagram", "database_schema"]).optional(),
          currentEditableTemplatePrompt: z.string().optional().nullable(),
          optionsCount: z.coerce.number().int().min(1).max(6).optional(),
          maxNodes: z.coerce.number().int().min(1).max(40).optional(),
        }),
      },
    },
    async (request, reply) => {
      // Admin + Engineer only
      await requireRole(["admin", "engineer"])(request as any, reply as any)
      if (reply.sent) return
      const body = request.body as {
        userIntent: string
        diagramType?: "architecture_system" | "class_uml" | "domain_class_diagram" | "database_schema"
        currentEditableTemplatePrompt?: string | null
        optionsCount?: number
        maxNodes?: number
      }

      try {
        const aiHeaders = {
          "x-ai-provider-forced":
            typeof (request.headers as any)?.["x-ai-provider-forced"] === "string"
              ? String((request.headers as any)["x-ai-provider-forced"])
              : undefined,
          "x-ai-allow-fallback":
            typeof (request.headers as any)?.["x-ai-allow-fallback"] === "string"
              ? String((request.headers as any)["x-ai-allow-fallback"])
              : undefined,
        }
        const res = await promptBuilderOptionsWithHeaders(
          {
            userIntent: body.userIntent,
            diagramType: normalizeDiagramType(body.diagramType),
            currentEditableTemplatePrompt: body.currentEditableTemplatePrompt ?? null,
            optionsCount: body.optionsCount ?? 4,
            maxNodes: body.maxNodes ?? 40,
          },
          aiHeaders
        )
        return { data: res }
      } catch (e) {
        if (e instanceof AiServiceHttpError) {
          return reply.code(e.status).send({
            error: e.status === 429 ? "RATE_LIMITED" : "AI_SERVICE_ERROR",
            message: e.bodyText || e.message,
          })
        }
        throw e
      }
    }
  )

  app.post(
    "/api/builder/ai/generate-final",
    {
      schema: {
        body: z
          .object({
            userIntent: z.string().optional().default(""),
            diagramType: z.enum(["architecture_system", "class_uml", "domain_class_diagram", "database_schema"]).optional(),
            currentEditableTemplatePrompt: z.string().optional().nullable(),
            model2Input: z.any(),
            maxNodes: z.coerce.number().int().min(1).max(40).optional(),
          })
          .superRefine((b, ctx) => {
            const intent = String(b.userIntent ?? "").trim()
            const tpl = String(b.currentEditableTemplatePrompt ?? "").trim()
            if (!intent && !tpl) {
              ctx.addIssue({
                code: "custom",
                message: "Provide userIntent and/or currentEditableTemplatePrompt",
                path: ["userIntent"],
              })
            }
          }),
      },
    },
    async (request, reply) => {
      await requireRole(["admin", "engineer"])(request as any, reply as any)
      if (reply.sent) return
      const { userIntent, diagramType, currentEditableTemplatePrompt, model2Input, maxNodes } = request.body as {
        userIntent?: string
        diagramType?: "architecture_system" | "class_uml" | "domain_class_diagram" | "database_schema"
        currentEditableTemplatePrompt?: string | null
        model2Input: any
        maxNodes?: number
      }

      try {
        const aiHeaders = {
          "x-ai-provider-forced":
            typeof (request.headers as any)?.["x-ai-provider-forced"] === "string"
              ? String((request.headers as any)["x-ai-provider-forced"])
              : undefined,
          "x-ai-allow-fallback":
            typeof (request.headers as any)?.["x-ai-allow-fallback"] === "string"
              ? String((request.headers as any)["x-ai-allow-fallback"])
              : undefined,
        }
        const res = await generateBuilderFinalWithHeaders(
          {
            userIntent: typeof userIntent === "string" ? userIntent : "",
            diagramType: normalizeDiagramType(diagramType ?? model2Input?.diagramType),
            currentEditableTemplatePrompt: currentEditableTemplatePrompt ?? null,
            model2Input,
            maxNodes: maxNodes ?? 40,
          },
          aiHeaders
        )

        const positioned = layoutCenterTopToBottom(res as any, maxNodes ?? 40)
        const designNotes =
          typeof (res as any).designNotes === "string" && String((res as any).designNotes).trim()
            ? String((res as any).designNotes).trim()
            : undefined
        return {
          data: {
            diagramType: normalizeDiagramType((res as any).diagramType ?? diagramType ?? "architecture_system"),
            nodes: positioned.nodes,
            edges: positioned.edges,
            designNotes,
          },
        }
      } catch (e) {
        if (e instanceof AiServiceHttpError) {
          return reply.code(e.status).send({
            error: e.status === 429 ? "RATE_LIMITED" : "AI_SERVICE_ERROR",
            message: e.bodyText || e.message,
          })
        }
        throw e
      }
    }
  )
}

