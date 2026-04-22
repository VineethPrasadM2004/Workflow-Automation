import { CreateBucketCommand, DeleteObjectCommand, GetObjectCommand, HeadBucketCommand, PutObjectCommand } from "@aws-sdk/client-s3"
import { env } from "../../env.js"
import { getS3Client } from "../pdf/storage.js"

let ensured = false
export async function ensureAvatarBucket() {
  if (ensured) return
  const s3 = getS3Client()
  try {
    await s3.send(new HeadBucketCommand({ Bucket: env.AVATAR_S3_BUCKET }))
  } catch {
    await s3.send(new CreateBucketCommand({ Bucket: env.AVATAR_S3_BUCKET }))
  }
  ensured = true
}

export async function putAvatarObject(opts: { key: string; body: Buffer; contentType: string }) {
  await ensureAvatarBucket()
  const s3 = getS3Client()
  await s3.send(
    new PutObjectCommand({
      Bucket: env.AVATAR_S3_BUCKET,
      Key: opts.key,
      Body: opts.body,
      ContentType: opts.contentType,
      CacheControl: "private, max-age=3600",
    })
  )
}

export async function getAvatarObject(key: string) {
  await ensureAvatarBucket()
  const s3 = getS3Client()
  return await s3.send(new GetObjectCommand({ Bucket: env.AVATAR_S3_BUCKET, Key: key }))
}

export async function deleteAvatarObject(key: string) {
  await ensureAvatarBucket()
  const s3 = getS3Client()
  await s3.send(new DeleteObjectCommand({ Bucket: env.AVATAR_S3_BUCKET, Key: key }))
}

