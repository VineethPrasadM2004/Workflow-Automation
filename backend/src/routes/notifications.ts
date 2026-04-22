import type { FastifyInstance } from "fastify"
import { z } from "zod"
import { getSession, requireRole } from "../features/auth/auth.js"
import { pushNotificationToUser, registerUserSocket } from "../features/notifications/ws-notifications.js"

export async function registerNotificationRoutes(app: FastifyInstance) {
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
    const token = await reply.jwtSign({ sub: session.sub, role: session.role, email: session.email }, { expiresIn: "5m" })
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
}

