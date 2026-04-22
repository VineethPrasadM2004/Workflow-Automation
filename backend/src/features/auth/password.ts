import bcrypt from "bcryptjs"
import type { FastifyInstance } from "fastify"
import { setSessionCookie } from "./auth.js"

export async function passwordLogin(app: FastifyInstance, reply: any, emailRaw: string, password: string) {
  const email = String(emailRaw || "").trim().toLowerCase()
  const user = await (app.prisma as any).user.findUnique({ where: { email } })
  if (!user || user.authProvider !== "password" || typeof user.passwordHash !== "string" || !user.passwordHash) {
    return reply.code(401).send({ error: "INVALID_CREDENTIALS", message: "Invalid email or password." })
  }
  const ok = await bcrypt.compare(password, user.passwordHash)
  if (!ok) return reply.code(401).send({ error: "INVALID_CREDENTIALS", message: "Invalid email or password." })

  await (app.prisma as any).user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })

  await setSessionCookie(reply, {
    sub: user.id,
    email: user.email,
    role: user.role,
    name: user.name ?? undefined,
  })
  return reply.code(200).send({ data: { ok: true } })
}

