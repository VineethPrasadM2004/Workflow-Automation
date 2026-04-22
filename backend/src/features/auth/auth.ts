import type { FastifyReply, FastifyRequest } from "fastify"
import { env } from "../../env.js"

export type AppUserRole = "admin" | "engineer" | "finops_analyst"

export type SessionClaims = {
  sub: string
  email: string
  role: AppUserRole
  name?: string
}

export function getSessionCookieName() {
  return "flowops_session"
}

export async function setSessionCookie(reply: FastifyReply, claims: SessionClaims) {
  const token = await reply.jwtSign(claims, { expiresIn: "7d" })
  reply.setCookie(getSessionCookieName(), token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  })
}

export function clearSessionCookie(reply: FastifyReply) {
  reply.clearCookie(getSessionCookieName(), { path: "/" })
}

export async function getSession(req: FastifyRequest): Promise<SessionClaims | null> {
  try {
    return (await req.jwtVerify({ onlyCookie: true })) as SessionClaims
  } catch {
    return null
  }
}

export function requireAuth(handler: (req: FastifyRequest, reply: FastifyReply, session: SessionClaims) => any) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const session = await getSession(req)
    if (!session) {
      return reply.code(401).send({ error: "UNAUTHENTICATED", message: "Please sign in." })
    }
    return handler(req, reply, session)
  }
}

export function requireRole(roles: AppUserRole[]) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const session = await getSession(req)
    if (!session) {
      return reply.code(401).send({ error: "UNAUTHENTICATED", message: "Please sign in." })
    }
    if (!roles.includes(session.role)) {
      return reply.code(403).send({ error: "FORBIDDEN", message: "You do not have access to this resource." })
    }
  }
}

