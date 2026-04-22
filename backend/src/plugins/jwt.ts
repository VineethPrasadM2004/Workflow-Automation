import jwt from "@fastify/jwt"
import type { FastifyInstance } from "fastify"
import { env } from "../env.js"

export async function registerJwt(app: FastifyInstance) {
  await app.register(jwt, {
    secret: env.AUTH_JWT_SECRET,
    cookie: {
      cookieName: "flowops_session",
      signed: false,
    },
  })
}

