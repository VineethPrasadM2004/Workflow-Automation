import fastifyRedis from "@fastify/redis"
import type { FastifyInstance } from "fastify"
import net from "node:net"
import { env } from "../env.js"

export async function registerRedis(app: FastifyInstance) {
  // @fastify/redis waits for an internal `ready` event (ping). If Redis isn't reachable,
  // the plugin can exceed Fastify's boot timeout and crash the whole server.
  // So we do a short TCP connectivity check first and only register Redis if it looks reachable.
  let redisReachable = false
  try {
    const u = new URL(env.REDIS_URL)
    const port = Number(u.port) || 6379
    const host = u.hostname

    redisReachable = await new Promise<boolean>((resolve) => {
      const socket = new net.Socket()
      const timeoutMs = 600

      const done = (v: boolean) => {
        socket.destroy()
        resolve(v)
      }

      socket.setTimeout(timeoutMs)
      socket.once("connect", () => done(true))
      socket.once("timeout", () => done(false))
      socket.once("error", () => done(false))
      socket.connect(port, host)
    })
  } catch {
    redisReachable = false
  }

  if (redisReachable) {
    await app.register(fastifyRedis, { url: env.REDIS_URL })
    // Prevent unhandled error spam from the underlying ioredis client.
    // @fastify/redis decorates `app.redis` when registered.
    app.redis?.on?.("error", (err: unknown) => {
      app.log.warn({ err }, "Redis connection error; continuing without Redis")
    })
  } else {
    app.log.warn("Redis unavailable; continuing without Redis")
  }
}

