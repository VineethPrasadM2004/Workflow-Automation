import type { FastifyInstance } from "fastify"
import { validatorCompiler, serializerCompiler } from "fastify-type-provider-zod"

import { registerAuthRoutes } from "./auth.js"
import { registerNotificationRoutes } from "./notifications.js"
import { registerBuilderAiRoutes } from "./builder-ai.js"
import { registerExecutionRoutes } from "./executions.js"
import { registerFinopsRoutes } from "./finops.js"
import { registerWorkflowRoutes } from "./workflows.js"
import { registerTemplateRoutes } from "./templates.js"
import { registerNodeDefinitionRoutes } from "./node-definitions.js"

export async function registerRoutes(app: FastifyInstance) {
  app.setValidatorCompiler(validatorCompiler)
  app.setSerializerCompiler(serializerCompiler)

  app.get("/health", async () => {
    return { status: "ok", service: "backend" }
  })

  await registerAuthRoutes(app)
  await registerNotificationRoutes(app)
  await registerBuilderAiRoutes(app)
  await registerWorkflowRoutes(app)
  await registerExecutionRoutes(app)
  await registerFinopsRoutes(app)
  await registerTemplateRoutes(app)
  await registerNodeDefinitionRoutes(app)
}

