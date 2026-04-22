import "dotenv/config"
import amqp from "amqplib"
import pino from "pino"
import { z } from "zod"

const logger = pino({ level: process.env.NODE_ENV === "production" ? "info" : "debug" })

const envSchema = z.object({
  RABBITMQ_URL: z.string().min(1),
  RABBITMQ_QUEUE: z.string().default("flowops.jobs"),
})

const env = envSchema.parse(process.env)

async function start() {
  while (true) {
    try {
      const connection = await amqp.connect(env.RABBITMQ_URL)
      const channel = await connection.createChannel()

      await channel.assertQueue(env.RABBITMQ_QUEUE, { durable: true })
      logger.info({ queue: env.RABBITMQ_QUEUE }, "Worker listening")

      channel.consume(env.RABBITMQ_QUEUE, (message) => {
        if (!message) return

        const payload = message.content.toString("utf-8")
        logger.info({ payload }, "Job received")

        channel.ack(message)
      })

      break
    } catch (error) {
      logger.warn({ error }, "RabbitMQ unavailable, retrying in 5s")
      await new Promise((resolve) => setTimeout(resolve, 5000))
    }
  }
}

start().catch((error) => {
  logger.error(error, "Worker failed to start")
  process.exit(1)
})
