// Prisma client type generation can lag during local dev; keep this module resilient.
import type { PrismaClient } from "@prisma/client"

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function isIsoDate(s: unknown): s is string {
  return typeof s === "string" && ISO_DATE_RE.test(s)
}

export function finopsClampRange(range: { from: string; to: string }, req: { from?: string; to?: string }) {
  const safeRangeFrom = isIsoDate(range.from) ? range.from : "1970-01-01"
  const safeRangeTo = isIsoDate(range.to) ? range.to : "2999-12-31"

  const fromRaw = isIsoDate(req.from) ? req.from : safeRangeFrom
  const toRaw = isIsoDate(req.to) ? req.to : safeRangeTo

  let from = fromRaw < safeRangeFrom ? safeRangeFrom : fromRaw
  let to = toRaw > safeRangeTo ? safeRangeTo : toRaw

  if (from > to) {
    // If the user reversed the range (or clamping crosses), collapse to a single day.
    from = to
  }

  return { from, to }
}

export async function finopsGetMeta(prisma: PrismaClient | any) {
  const agg = await prisma.finOpsCostRecord.aggregate({
    _min: { date: true },
    _max: { date: true },
  })

  const from = agg._min.date ? agg._min.date.toISOString().slice(0, 10) : ""
  const to = agg._max.date ? agg._max.date.toISOString().slice(0, 10) : ""
  const period = isIsoDate(to) ? to.slice(0, 7) : ""

  return { from, to, period }
}

