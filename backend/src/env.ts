import dotenv from "dotenv"

// Load .env, then .env.local (overrides for local dev, e.g. localhost instead of redis/postgres)
dotenv.config()
dotenv.config({ path: ".env.local", override: true })

import { z } from "zod"

/**
 * On Windows, `localhost` often resolves to IPv6 (::1) while local servers (e.g. uvicorn)
 * listen on IPv4 only — fetch then hits the wrong socket and returns a useless 500 body.
 * Docker/Linux backends should use a service hostname (e.g. ai-service), not localhost.
 */
function normalizeAiServiceBaseUrl(url: string): string {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return url.replace(/\/$/, "")
  }
  if (process.platform === "win32" && (u.hostname === "localhost" || u.hostname === "::1")) {
    u.hostname = "127.0.0.1"
  }
  return u.toString().replace(/\/$/, "")
}

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(3001),
  HOST: z.string().default("0.0.0.0"),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  AI_SERVICE_BASE_URL: z.string().url().default("http://localhost:8000"),
  LOCALSTACK_S3_ENDPOINT: z.string().url().optional(),
  AWS_REGION: z.string().default("us-east-1"),
  AWS_ACCESS_KEY_ID: z.string().default("test"),
  AWS_SECRET_ACCESS_KEY: z.string().default("test"),
  PDF_S3_BUCKET: z.string().default("flowops-pdfs-dev"),
  AVATAR_S3_BUCKET: z.string().default("flowops-avatars-dev"),
  FRONTEND_BASE_URL: z.string().url().default("http://localhost:3000"),
  AUTH_JWT_SECRET: z.string().min(16),
  GOOGLE_CLIENT_ID: z.string().min(1),
  GOOGLE_CLIENT_SECRET: z.string().min(1),
  GOOGLE_REDIRECT_URL: z.string().url(),
})

const _env = envSchema.parse(process.env)

export const env = {
  ..._env,
  AI_SERVICE_BASE_URL: normalizeAiServiceBaseUrl(_env.AI_SERVICE_BASE_URL),
}
