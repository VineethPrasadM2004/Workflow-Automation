import dotenv from "dotenv"
dotenv.config()
dotenv.config({ path: ".env.local", override: true })

import { PrismaClient } from "@prisma/client"
import { getStarterTemplatesWithIds } from "../src/seed-templates.js"
import { seedFinOps } from "../src/finops/seed-finops.js"
import bcrypt from "bcryptjs"

const prisma = new PrismaClient()

async function main() {
  // Seed password-based accounts for Admin + FinOps Analyst (Engineer stays Google OAuth-only).
  // These are safe for local dev only.
  const adminEmail = "admin@flowops.local"
  const adminPassword = "Admin@12345"
  const finopsEmail = "finops@flowops.local"
  const finopsPassword = "FinOps@12345"

  const [adminHash, finopsHash] = await Promise.all([bcrypt.hash(adminPassword, 10), bcrypt.hash(finopsPassword, 10)])
  await (prisma as any).user.upsert({
    where: { email: adminEmail },
    create: {
      email: adminEmail,
      name: "FlowOps Admin",
      role: "admin",
      authProvider: "password",
      passwordHash: adminHash,
    },
    update: {
      role: "admin",
      authProvider: "password",
      passwordHash: adminHash,
    },
  })
  await (prisma as any).user.upsert({
    where: { email: finopsEmail },
    create: {
      email: finopsEmail,
      name: "FinOps Analyst",
      role: "finops_analyst",
      authProvider: "password",
      passwordHash: finopsHash,
    },
    update: {
      role: "finops_analyst",
      authProvider: "password",
      passwordHash: finopsHash,
    },
  })
  console.log("Seeded local password users:")
  console.log(`- admin: ${adminEmail} / ${adminPassword}`)
  console.log(`- finops: ${finopsEmail} / ${finopsPassword}`)

  const count = await prisma.workflowTemplate.count()
  if (count > 0) {
    console.log("Templates already seeded, skipping.")
  }

  if (count === 0) {
    const templates = getStarterTemplatesWithIds(String(Date.now()))
    for (const t of templates) {
      await prisma.workflowTemplate.create({
        data: {
          name: t.name,
          description: t.description,
          category: t.category,
          tags: t.tags,
          nodes: t.nodes as object,
          edges: t.edges as object,
        },
      })
    }
    console.log(`Seeded ${templates.length} templates.`)
  }

  const finopsSeed = Number(process.env.FINOPS_DATASET_SEED ?? 20260331)
  const finopsSeedResult = await seedFinOps(prisma as any, finopsSeed)
  if ((finopsSeedResult as any)?.skipped) console.log("FinOps already seeded, skipping.")
  else
    console.log(
      `Seeded FinOps dataset (seed=${finopsSeed}, period=${(finopsSeedResult as any).range?.period}).`
    )
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
