import { S3Client, PutObjectCommand, CreateBucketCommand, HeadBucketCommand, GetObjectCommand } from "@aws-sdk/client-s3"
import { env } from "../../env.js"
import fs from "node:fs/promises"
import path from "node:path"
import { NodeHttpHandler } from "@smithy/node-http-handler"

const endpoint = env.LOCALSTACK_S3_ENDPOINT ?? (env.NODE_ENV === "development" ? "http://localhost:4566" : undefined)

export function getS3Client() {
  // In local dev, LocalStack is often not running. The AWS SDK defaults can hang for a long time
  // on connection attempts, making /pdf appear "stuck". Use short timeouts so we can quickly
  // fall back to disk cache.
  const requestHandler =
    env.NODE_ENV === "development"
      ? new NodeHttpHandler({
          connectionTimeout: 1500,
          requestTimeout: 3000,
        })
      : undefined
  return new S3Client({
    region: env.AWS_REGION,
    endpoint,
    forcePathStyle: true,
    ...(requestHandler ? { requestHandler } : {}),
    credentials: {
      accessKeyId: env.AWS_ACCESS_KEY_ID,
      secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
    },
  })
}

let ensured = false
export async function ensurePdfBucket() {
  if (ensured) return
  const s3 = getS3Client()
  try {
    await s3.send(new HeadBucketCommand({ Bucket: env.PDF_S3_BUCKET }))
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket: env.PDF_S3_BUCKET }))
  }
  ensured = true
}

export async function putPdfObject(key: string, pdf: Buffer) {
  try {
    await ensurePdfBucket()
    const s3 = getS3Client()
    await s3.send(
      new PutObjectCommand({
        Bucket: env.PDF_S3_BUCKET,
        Key: key,
        Body: pdf,
        ContentType: "application/pdf",
      })
    )
    return
  } catch (e) {
    // Local dev fallback: if LocalStack/S3 endpoint isn't running, persist to disk so
    // "Export PDF" still works.
    if (env.NODE_ENV !== "development") throw e
    const root = path.join(process.cwd(), ".pdf-cache")
    const filePath = path.join(root, key)
    await fs.mkdir(path.dirname(filePath), { recursive: true })
    await fs.writeFile(filePath, pdf)
  }
}

export async function getPdfObject(key: string) {
  try {
    await ensurePdfBucket()
    const s3 = getS3Client()
    const res = await s3.send(new GetObjectCommand({ Bucket: env.PDF_S3_BUCKET, Key: key }))
    const buf = Buffer.from(await res.Body!.transformToByteArray())
    return buf
  } catch (e) {
    if (env.NODE_ENV !== "development") throw e
    const root = path.join(process.cwd(), ".pdf-cache")
    const filePath = path.join(root, key)
    return await fs.readFile(filePath)
  }
}

