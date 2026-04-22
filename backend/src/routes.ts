export { registerRoutes } from "./routes/index.js"

/*

import type { FastifyInstance } from "fastify"
import { z } from "zod"
import { validatorCompiler, serializerCompiler } from "fastify-type-provider-zod"
import { validateWorkflow } from "./workflow-validation.js"
import { renderWorkflowPdfFromFrontend } from "./pdf-render.js"
import { getPdfObject, putPdfObject } from "./pdf-storage.js"
import { runExecutionSync } from "./execution-engine.js"
import { finopsClampRange, finopsGetMeta } from "./finops/queries.js"
import { enrichRecommendation, explainAnomaly } from "./finops/ai-client.js"
import {
  promptBuilderOptions,
  promptBuilderOptionsWithHeaders,
  generateBuilderFinal,
  generateBuilderFinalWithHeaders,
  AiServiceHttpError,
} from "./builder-ai-client.js"
import { layoutCenterTopToBottom } from "./builder-layout.js"
import { buildGoogleAuthUrl, exchangeCodeForTokens, fetchGoogleUserInfo } from "./oauth-google.js"
import { clearSessionCookie, getSession, setSessionCookie, requireRole } from "./auth.js"
import { env } from "./env.js"
import { passwordLogin } from "./auth-password.js"
import { deleteAvatarObject, getAvatarObject, putAvatarObject } from "./avatar-storage.js"
import { pushNotificationToUser, registerUserSocket } from "./ws-notifications.js"

const workflowMetadataSchema = z.object({
  name: z.string().min(1),
  key: z.string().min(1).regex(/^[a-z0-9-]+$/),
  description: z.string().optional(),
  category: z.string().optional(),
  tags: z.array(z.string()).optional(),
  diagramType: z
    .enum(["architecture_system", "class_uml", "domain_class_diagram", "database_schema"])
    .optional(),
})

type DiagramType = "architecture_system" | "class_uml" | "domain_class_diagram" | "database_schema"

function normalizeDiagramType(value: unknown): DiagramType {
  const v = typeof value === "string" ? value.trim().toLowerCase() : ""
  if (v === "class_uml") return "class_uml"
  if (v === "domain_class_diagram") return "domain_class_diagram"
  if (v === "database_schema") return "database_schema"
  return "architecture_system"
}
// (legacy code continues; kept commented to avoid duplicate exports)

const nodeSchema = z
  .object({
    id: z.string(),
    type: z.string(),
    position: z.object({ x: z.number(), y: z.number() }),
    shape: z.string().optional(),
    width: z.number().optional(),
    height: z.number().optional(),
    data: z.record(z.string(), z.unknown()),
  })
  .passthrough()

const edgeSchema = z
  .object({
    id: z.string(),
    source: z.string(),
    target: z.string(),
    sourceHandle: z.string().optional(),
    targetHandle: z.string().optional(),
    label: z.string().optional(),
    data: z.record(z.string(), z.unknown()).optional(),
  })
  .passthrough()

export async function registerRoutes(app: FastifyInstance) {
  app.setValidatorCompiler(validatorCompiler)
  app.setSerializerCompiler(serializerCompiler)

  app.get("/health", async () => {
    return { status: "ok", service: "backend" }
  })

  // -----------------------------
  // Auth (Google OAuth) + RBAC
  // -----------------------------

  app.get("/api/me", async (req, reply) => {
    const session = await getSession(req)
    if (!session) return reply.code(200).send({ data: { user: null } })
    const user = await (app.prisma as any).user.findUnique({
      where: { id: session.sub },
      select: { avatarUrl: true, authProvider: true },
    })
    return reply.code(200).send({
      data: {
        user: {
          id: session.sub,
          email: session.email,
          name: session.name ?? null,
          role: session.role,
          avatarUrl: (user?.avatarUrl as string | null) ?? null,
          authProvider: (user?.authProvider as any) ?? null,
        },
      },
    })
  })

  app.patch(
    "/api/me/profile",
    {
      schema: {
        body: z.object({
          name: z.string().trim().min(1).max(80).nullable().optional(),
        }),
      },
    },
    async (req, reply) => {
      await requireRole(["admin", "engineer", "finops_analyst"])(req as any, reply as any)
      if (reply.sent) return
      const session = await getSession(req)
      if (!session) return reply.code(401).send({ error: "UNAUTHENTICATED", message: "Please sign in." })

      const body = req.body as { name?: string | null }
      const nextName = typeof body.name === "string" ? body.name.trim() : null

      await (app.prisma as any).user.update({
        where: { id: session.sub },
        data: { name: nextName },
      })

      await setSessionCookie(reply, { ...session, name: nextName ?? undefined })
      return reply.code(200).send({ data: { ok: true } })
    }
  )

  app.post(
    "/api/me/avatar",
    {
      schema: {
        body: z.object({
          contentType: z.string().min(3),
          dataBase64: z.string().min(1),
        }),
      },
    },
    async (req, reply) => {
      await requireRole(["admin", "engineer", "finops_analyst"])(req as any, reply as any)
      if (reply.sent) return
      const session = await getSession(req)
      if (!session) return reply.code(401).send({ error: "UNAUTHENTICATED", message: "Please sign in." })

      const body = req.body as { contentType: string; dataBase64: string }
      const contentType = body.contentType
      if (!/^image\/(png|jpeg|jpg|gif|webp)$/.test(contentType)) {
        return reply.code(400).send({ error: "BAD_REQUEST", message: "Unsupported image type" })
      }

      const buf = Buffer.from(body.dataBase64, "base64")
      if (buf.length > 2 * 1024 * 1024) {
        return reply.code(400).send({ error: "BAD_REQUEST", message: "Max avatar size is 2MB" })
      }

      const ext =
        contentType === "image/png"
          ? "png"
          : contentType === "image/webp"
            ? "webp"
            : contentType === "image/gif"
              ? "gif"
              : "jpg"
      const key = `avatars/${session.sub}/${Date.now()}.${ext}`

      await putAvatarObject({ key, body: buf, contentType })

      // Best-effort cleanup: if user had an existing S3 avatar, delete it.
      try {
        const prev = await (app.prisma as any).user.findUnique({
          where: { id: session.sub },
          select: { avatarUrl: true },
        })
        const prevUrl = (prev?.avatarUrl as string | null) ?? null
        if (prevUrl?.startsWith("s3key:")) {
          const raw = prevUrl.slice("s3key:".length)
          const prevKey = raw.split("@")[0]!
          if (prevKey && prevKey !== key) await deleteAvatarObject(prevKey)
        }
      } catch {
        // ignore cleanup failures
      }

      await (app.prisma as any).user.update({
        where: { id: session.sub },
        data: { avatarUrl: `s3key:${key}@${Date.now()}` },
      })

      return reply.code(200).send({ data: { ok: true } })
    }
  )

  app.get("/api/me/avatar", async (req, reply) => {
    // NOTE: images are fetched as subresource requests; SameSite=lax cookies won't be sent
    // cross-site (e.g. localhost:3000 -> localhost:3002). Support an ephemeral JWT token
    // via query string to authorize the fetch.
    const token = typeof (req.query as any)?.token === "string" ? String((req.query as any).token) : ""

    const session = await getSession(req)
    let userId = session?.sub ?? ""

    if (!userId && token) {
      try {
        const claims = (app.jwt as any).verify(token) as any
        userId = String(claims?.sub ?? "")
      } catch {
        // ignore
      }
    }

    if (!userId) return reply.code(401).send({ error: "UNAUTHENTICATED", message: "Please sign in." })

    const user = await (app.prisma as any).user.findUnique({
      where: { id: userId },
      select: { avatarUrl: true },
    })
    const avatarUrl = (user?.avatarUrl as string | null) ?? null
    if (!avatarUrl) return reply.code(404).send({ error: "NOT_FOUND", message: "No avatar" })

    if (avatarUrl.startsWith("s3key:")) {
      const raw = avatarUrl.slice("s3key:".length)
      const key = raw.split("@")[0]!
      const obj = await getAvatarObject(key)
      reply.header("Content-Type", obj.ContentType ?? "application/octet-stream")
      reply.header("Cache-Control", "private, max-age=3600")
      return reply.send(obj.Body)
    }

    // Avoid client-side requests to Google avatar URLs which can 429 rate-limit.
    // If this is a Google avatar URL, proxy it once and cache it into S3, then serve from S3 on future requests.
    try {
      const u = new URL(avatarUrl)
      const isHttps = u.protocol === "https:"
      const host = u.hostname.toLowerCase()
      const isGoogleAvatar = host === "lh3.googleusercontent.com"
      if (isHttps && isGoogleAvatar) {
        const res = await fetch(avatarUrl, {
          headers: {
            // Some CDNs rate-limit aggressively without a UA
            "User-Agent": "FlowOps/1.0",
          },
        })
        if (!res.ok) {
          return reply
            .code(502)
            .send({ error: "AVATAR_FETCH_FAILED", message: `Failed to fetch avatar (${res.status})` })
        }
        const contentType = res.headers.get("content-type") ?? "application/octet-stream"
        if (!contentType.startsWith("image/")) {
          return reply.code(502).send({ error: "AVATAR_FETCH_FAILED", message: "Avatar was not an image" })
        }
        const buf = Buffer.from(await res.arrayBuffer())
        if (buf.length > 2 * 1024 * 1024) {
          return reply.code(502).send({ error: "AVATAR_FETCH_FAILED", message: "Avatar too large" })
        }
        const ext = contentType.includes("png")
          ? "png"
          : contentType.includes("webp")
            ? "webp"
            : contentType.includes("gif")
              ? "gif"
              : "jpg"
        const key = `avatars/${userId}/google.${ext}`
        await putAvatarObject({ key, body: buf, contentType })
        await (app.prisma as any).user.update({
          where: { id: userId },
          data: { avatarUrl: `s3key:${key}@${Date.now()}` },
        })
        reply.header("Content-Type", contentType)
        reply.header("Cache-Control", "private, max-age=3600")
        return reply.send(buf)
      }
    } catch {
      // ignore and fall back
    }

    // Fallback: redirect to remote avatar URL
    return reply.redirect(avatarUrl)
  })

  app.delete("/api/me/avatar", async (req, reply) => {
    await requireRole(["admin", "engineer", "finops_analyst"])(req as any, reply as any)
    if (reply.sent) return
    const session = await getSession(req)
    if (!session) return reply.code(401).send({ error: "UNAUTHENTICATED", message: "Please sign in." })

    const user = await (app.prisma as any).user.findUnique({
      where: { id: session.sub },
      select: { avatarUrl: true },
    })
    const avatarUrl = (user?.avatarUrl as string | null) ?? null
    if (avatarUrl?.startsWith("s3key:")) {
      const raw = avatarUrl.slice("s3key:".length)
      const key = raw.split("@")[0]!
      try {
        await deleteAvatarObject(key)
      } catch {
        // best-effort: still clear DB pointer even if object is missing
      }
    }

    await (app.prisma as any).user.update({
      where: { id: session.sub },
      data: { avatarUrl: null },
    })
    return reply.code(200).send({ data: { ok: true } })
  })

  // -----------------------------
  // In-app Notifications
  // -----------------------------

  app.get("/api/admin/users", async (req, reply) => {
    await requireRole(["admin"])(req as any, reply as any)
    if (reply.sent) return

    const q = typeof (req.query as any)?.q === "string" ? String((req.query as any).q).trim() : ""
    const role = typeof (req.query as any)?.role === "string" ? String((req.query as any).role) : ""
    const roleFilter = ["engineer", "finops_analyst"].includes(role) ? role : undefined

    const users = await (app.prisma as any).user.findMany({
      where: {
        role: roleFilter ? roleFilter : { in: ["engineer", "finops_analyst"] },
        ...(q
          ? {
              OR: [
                { email: { contains: q, mode: "insensitive" } },
                { name: { contains: q, mode: "insensitive" } },
                { id: { contains: q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: [{ updatedAt: "desc" }],
      take: 25,
      select: { id: true, email: true, name: true, role: true },
    })
    return reply.code(200).send({ data: { users } })
  })

  app.post(
    "/api/admin/notifications",
    {
      schema: {
        body: z.object({
          recipientUserId: z.string().min(1),
          message: z.string().trim().min(1).max(4000),
        }),
      },
    },
    async (req, reply) => {
      await requireRole(["admin"])(req as any, reply as any)
      if (reply.sent) return
      const session = await getSession(req)
      if (!session) return reply.code(401).send({ error: "UNAUTHENTICATED", message: "Please sign in." })

      const body = req.body as { recipientUserId: string; message: string }

      const recipient = await (app.prisma as any).user.findUnique({
        where: { id: body.recipientUserId },
        select: { id: true, role: true },
      })
      if (!recipient) return reply.code(404).send({ error: "NOT_FOUND", message: "User not found" })
      if (!["engineer", "finops_analyst"].includes(String(recipient.role))) {
        return reply.code(400).send({ error: "BAD_REQUEST", message: "Recipient must be engineer or finops_analyst" })
      }

      const n = await (app.prisma as any).notification.create({
        data: {
          recipientUserId: body.recipientUserId,
          createdByUserId: session.sub,
          message: body.message.trim(),
        },
        select: { id: true, createdAt: true, message: true, readAt: true, recipientUserId: true },
      })
      pushNotificationToUser(String(n.recipientUserId), {
        type: "notification.created",
        notification: {
          id: String(n.id),
          message: String(n.message),
          createdAt: new Date(n.createdAt).toISOString(),
          readAt: n.readAt ? new Date(n.readAt).toISOString() : null,
        },
      })
      return reply.code(200).send({ data: { ok: true, notification: n } })
    }
  )

  app.get("/api/me/notifications", async (req, reply) => {
    await requireRole(["admin", "engineer", "finops_analyst"])(req as any, reply as any)
    if (reply.sent) return
    const session = await getSession(req)
    if (!session) return reply.code(401).send({ error: "UNAUTHENTICATED", message: "Please sign in." })

    const items = await (app.prisma as any).notification.findMany({
      where: { recipientUserId: session.sub },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        message: true,
        createdAt: true,
        readAt: true,
        createdByUserId: true,
      },
    })
    return reply.code(200).send({ data: { items } })
  })

  app.get("/api/me/notifications/unread-count", async (req, reply) => {
    await requireRole(["admin", "engineer", "finops_analyst"])(req as any, reply as any)
    if (reply.sent) return
    const session = await getSession(req)
    if (!session) return reply.code(401).send({ error: "UNAUTHENTICATED", message: "Please sign in." })

    const unreadCount = await (app.prisma as any).notification.count({
      where: { recipientUserId: session.sub, readAt: null },
    })
    return reply.code(200).send({ data: { unreadCount } })
  })

  app.post("/api/me/notifications/:id/read", async (req, reply) => {
    await requireRole(["admin", "engineer", "finops_analyst"])(req as any, reply as any)
    if (reply.sent) return
    const session = await getSession(req)
    if (!session) return reply.code(401).send({ error: "UNAUTHENTICATED", message: "Please sign in." })

    const id = String((req.params as any).id ?? "")
    const n = await (app.prisma as any).notification.findUnique({
      where: { id },
      select: { id: true, recipientUserId: true, readAt: true },
    })
    if (!n || n.recipientUserId !== session.sub) {
      return reply.code(404).send({ error: "NOT_FOUND", message: "Notification not found" })
    }
    if (n.readAt) return reply.code(200).send({ data: { ok: true } })

    await (app.prisma as any).notification.update({
      where: { id },
      data: { readAt: new Date() },
    })
    return reply.code(200).send({ data: { ok: true } })
  })

  app.get("/api/ws/token", async (req, reply) => {
    await requireRole(["admin", "engineer", "finops_analyst"])(req as any, reply as any)
    if (reply.sent) return
    const session = await getSession(req)
    if (!session) return reply.code(401).send({ error: "UNAUTHENTICATED", message: "Please sign in." })
    const token = await reply.jwtSign(
      { sub: session.sub, role: session.role, email: session.email },
      { expiresIn: "5m" }
    )
    return reply.code(200).send({ data: { token } })
  })

  app.get("/ws/notifications", { websocket: true }, async (socket, req) => {
    const token = typeof (req.query as any)?.token === "string" ? String((req.query as any).token) : ""
    if (!token) {
      try {
        socket.close()
      } catch {}
      return
    }

    let claims: any = null
    try {
      claims = (app.jwt as any).verify(token)
    } catch {
      try {
        socket.close()
      } catch {}
      return
    }

    const userId = String(claims?.sub ?? "")
    if (!userId) {
      try {
        socket.close()
      } catch {}
      return
    }

    registerUserSocket(userId, socket as any)
  })

  app.get("/api/auth/logout", async (_req, reply) => {
    clearSessionCookie(reply)
    return reply.code(204).send()
  })

  app.post(
    "/api/auth/password/login",
    {
      schema: {
        body: z.object({
          email: z.string().min(3),
          password: z.string().min(1),
        }),
      },
    },
    async (req, reply) => {
      const body = req.body as { email: string; password: string }
      return passwordLogin(app, reply, body.email, body.password)
    }
  )

  app.get("/api/auth/google/start", async (req, reply) => {
    const next = typeof (req.query as any)?.next === "string" ? String((req.query as any).next) : "/"
    const state = await reply.jwtSign({ next }, { expiresIn: "10m" })
    return reply.redirect(buildGoogleAuthUrl(state))
  })

  app.get("/api/auth/google/callback", async (req, reply) => {
    const code = typeof (req.query as any)?.code === "string" ? String((req.query as any).code) : ""
    const state = typeof (req.query as any)?.state === "string" ? String((req.query as any).state) : ""
    if (!code) return reply.code(400).send({ error: "BAD_REQUEST", message: "Missing code" })

    let next = "/"
    if (state) {
      try {
        const decoded = req.server.jwt.verify(state) as any
        if (typeof decoded?.next === "string" && decoded.next.startsWith("/")) next = decoded.next
      } catch {
        // ignore state failures
      }
    }

    const tokens = await exchangeCodeForTokens(code)
    const info = await fetchGoogleUserInfo(tokens.access_token)
    if (!info.email) return reply.code(400).send({ error: "BAD_REQUEST", message: "Google account missing email" })

    const email = info.email.toLowerCase()
    const user = await (app.prisma as any).user.upsert({
      where: { email },
      create: {
        email,
        name: info.name,
        avatarUrl: info.picture,
        role: "engineer",
        authProvider: "google",
        lastLoginAt: new Date(),
      },
      update: {
        name: info.name,
        avatarUrl: info.picture,
        authProvider: "google",
        lastLoginAt: new Date(),
      },
    })

    await setSessionCookie(reply, {
      sub: user.id,
      email: user.email,
      role: user.role as any,
      name: user.name ?? undefined,
    })

    return reply.redirect(`${env.FRONTEND_BASE_URL.replace(/\/$/, "")}${next}`)
  })

  // -----------------------------
  // Builder AI (Gemini 2.5 Flash)
  // -----------------------------

  app.post(
    "/api/builder/ai/prompt-options",
    {
      schema: {
        body: z.object({
          userIntent: z.string().min(1),
          diagramType: z
            .enum(["architecture_system", "class_uml", "domain_class_diagram", "database_schema"])
            .optional(),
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
            diagramType: z
            .enum(["architecture_system", "class_uml", "domain_class_diagram", "database_schema"])
            .optional(),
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
      const {
        userIntent,
        diagramType,
        currentEditableTemplatePrompt,
        model2Input,
        maxNodes,
      } = request.body as {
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
          const util = ((Number(r._sum.cpuUtilization ?? 0) + Number(r._sum.memoryUtilization ?? 0)) / 2) / Math.max(1, Number(r._count.service ?? 1))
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
          series: seriesRows.map((r: any) => ({ date: r.date.toISOString().slice(0, 10), actual: Number((r._sum.cost ?? 0).toFixed(2)) })),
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

  app.post<{ Params: { id: string } }>("/api/finops/anomalies/:id/generate-explanation", async (request, reply) => {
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
  })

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

  app.get(
    "/api/finops/budgets",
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
      const rows = await prisma.finOpsBudget.findMany({
        where: { period },
        orderBy: [{ environment: "asc" }, { team: "asc" }],
      })
      return {
        data: rows.map((b: any) => ({
          id: b.id,
          name: b.name,
          team: b.team,
          environment: b.environment,
          period: b.period,
          limit: b.limit,
          current: b.current,
          predictedEndOfMonth: b.predictedEndOfMonth ?? undefined,
        })),
      }
    }
  )

  app.post<{ Params: { id: string } }>("/api/executions/:id/retry", async (request, reply) => {
    await requireRole(["admin", "engineer"])(request as any, reply as any)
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
        triggerType: prev.triggerType,
        triggerPayload: prev.triggerPayload ?? {},
        nodesSnapshot: prev.nodesSnapshot ?? [],
        edgesSnapshot: prev.edgesSnapshot ?? [],
        retryCount: (prev.retryCount ?? 0) + 1,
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
          diagramType: z
            .enum(["architecture_system", "class_uml", "domain_class_diagram", "database_schema"])
            .optional(),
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
        const token = await reply.jwtSign(
          { sub: session.sub, role: session.role, email: session.email, name: session.name },
          { expiresIn: "5m" }
        )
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

  app.post("/api/workflows/import", {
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
  }, async (request, reply) => {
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
  })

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

  // --- Template APIs ---
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const prisma = app.prisma as any
  app.get("/api/templates", async () => {
    let templates = await prisma.workflowTemplate.findMany({
      orderBy: { updatedAt: "desc" },
    })
    if (templates.length === 0) {
      const { getStarterTemplatesWithIds } = await import("./seed-templates.js")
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

  // --- Node definitions API (for Builder) ---
  app.get("/api/node-definitions", async () => {
    const { NODE_REGISTRY } = await import("./node-definitions.js")
    return { data: NODE_REGISTRY }
  })
}
*/
