import Fastify from "fastify"
import { env } from "./env.js"
import { registerPlugins } from "./plugins/index.js"
import { registerRoutes } from "./routes/index.js"

const app = Fastify({
  logger: {
    level: env.NODE_ENV === "production" ? "info" : "debug",
    transport:
      env.NODE_ENV === "production"
        ? undefined
        : {
            target: "pino-pretty",
            options: { colorize: true },
          },
  },
})

app.setErrorHandler((err, _req, reply) => {
  const msg = (err as Error)?.message ?? String(err)
  if (msg.includes("Can't reach database server")) {
    return reply.code(503).send({
      error: "DATABASE_UNAVAILABLE",
      message:
        msg +
        "\n\nStart Postgres (docker): `docker compose -f backend/docker-compose.yml up -d postgres`",
    })
  }
  // Defer to Fastify's default error serialization for everything else.
  reply.send(err)
})

await registerPlugins(app)
await registerRoutes(app)

const start = async () => {
  try {
    await app.listen({ port: env.PORT, host: env.HOST })
  } catch (error) {
    app.log.error(error)
    process.exit(1)
  }
}

void start()
