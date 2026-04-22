const { PrismaClient } = require("@prisma/client")

async function main() {
  const p = new PrismaClient()
  try {
    const counts = await p.user.groupBy({
      by: ["role"],
      _count: { _all: true },
      where: { role: { in: ["engineer", "finops_analyst"] } },
    })
    console.log(JSON.stringify(counts, null, 2))
  } finally {
    await p.$disconnect()
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})

