import type { FastifyInstance } from "fastify"

import { registerCors } from "./cors.js"
import { registerCookie } from "./cookie.js"
import { registerJwt } from "./jwt.js"
import { registerWebsocket } from "./websocket.js"
import { registerRedis } from "./redis.js"
import { registerPrisma } from "./prisma.js"

export async function registerPlugins(app: FastifyInstance) {
  await registerCors(app)
  await registerCookie(app)
  await registerJwt(app)
  await registerWebsocket(app)
  await registerRedis(app)
  await registerPrisma(app)
}

