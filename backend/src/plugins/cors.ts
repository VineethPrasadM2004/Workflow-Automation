import cors from "@fastify/cors"
import type { FastifyInstance } from "fastify"

export async function registerCors(app: FastifyInstance) {
  await app.register(cors, {
    origin: true,
    credentials: true,
    // Default is GET,HEAD,POST only — PATCH/DELETE preflights fail without this.
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  })
}

