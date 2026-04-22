import type { FastifyInstance } from "fastify"
import { z } from "zod"
import { buildGoogleAuthUrl, exchangeCodeForTokens, fetchGoogleUserInfo } from "../features/auth/oauth-google.js"
import { clearSessionCookie, getSession, setSessionCookie, requireRole } from "../features/auth/auth.js"
import { env } from "../env.js"
import { passwordLogin } from "../features/auth/password.js"
import { deleteAvatarObject, getAvatarObject, putAvatarObject } from "../features/avatars/storage.js"

export async function registerAuthRoutes(app: FastifyInstance) {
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
}

