import type { FastifyInstance } from "fastify"

export async function registerNodeDefinitionRoutes(app: FastifyInstance) {
  // --- Node definitions API (for Builder) ---
  app.get("/api/node-definitions", async () => {
    const { NODE_REGISTRY } = await import("../features/workflows/node-definitions.js")
    return { data: NODE_REGISTRY }
  })
}

