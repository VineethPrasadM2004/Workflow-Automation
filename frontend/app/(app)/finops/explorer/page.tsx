"use client"

import { useMemo, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { SpendTrendChart } from "@/components/finops/charts/spend-trend-chart"
import { Skeleton } from "@/components/ui/skeleton"
import { getFinOpsDefaultRange } from "@/lib/finops/range"
import { useFinOpsExplorer, useFinOpsMeta } from "@/hooks/use-finops-api"
import { ArrowUpDown, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useFinOpsStore } from "@/stores/finops-store"

export default function FinOpsExplorerPage() {
  const metaQ = useFinOpsMeta()
  const storeRange = useFinOpsStore((s) => s.range)
  const def = storeRange ?? metaQ.data?.range ?? getFinOpsDefaultRange()
  const [service, setService] = useState<string>("all")
  const [environment, setEnvironment] = useState<string>("all")
  const [team, setTeam] = useState<string>("all")
  const [q, setQ] = useState("")
  const [sort, setSort] = useState<"total" | "growth" | "util">("total")

  const explorerQ = useFinOpsExplorer({
    from: def.from,
    to: def.to,
    service: service === "all" ? undefined : service,
    environment: environment === "all" ? undefined : environment,
    team: team === "all" ? undefined : team,
  })

  const rows = useMemo(() => {
    const base = explorerQ.data?.rows ?? []
    const filtered = q ? base.filter((r) => r.service.toLowerCase().includes(q.toLowerCase())) : base
    const sorted = [...filtered].sort((a, b) => {
      if (sort === "growth") return b.growthPct - a.growthPct
      if (sort === "util") return a.utilizationPct - b.utilizationPct
      return b.totalCost - a.totalCost
    })
    return sorted
  }, [explorerQ.data?.rows, q, sort])

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <SpendTrendChart
          title="Time series cost graph"
          description={`Daily spend (${def.from} → ${def.to})`}
          data={explorerQ.data?.series}
          loading={explorerQ.isLoading}
        />
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Filters</CardTitle>
            <CardDescription>Slice by service, environment, and team</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select value={service} onValueChange={setService}>
                <SelectTrigger>
                  <SelectValue placeholder="Service" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All services</SelectItem>
                  {["EC2", "RDS", "S3", "Lambda", "EKS", "ElastiCache", "CloudFront", "OpenSearch"].map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={environment} onValueChange={setEnvironment}>
                <SelectTrigger>
                  <SelectValue placeholder="Environment" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All environments</SelectItem>
                  <SelectItem value="prod">prod</SelectItem>
                  <SelectItem value="staging">staging</SelectItem>
                  <SelectItem value="dev">dev</SelectItem>
                </SelectContent>
              </Select>

              <Select value={team} onValueChange={setTeam}>
                <SelectTrigger>
                  <SelectValue placeholder="Team" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All teams</SelectItem>
                  {["Platform", "Data", "Security", "Growth", "Core"].map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={sort} onValueChange={(v) => setSort(v as any)}>
                <SelectTrigger>
                  <SelectValue placeholder="Sort" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="total">Sort: total cost</SelectItem>
                  <SelectItem value="growth">Sort: growth %</SelectItem>
                  <SelectItem value="util">Sort: lowest utilization</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input placeholder="Search services…" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" />
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base">Breakdown table</CardTitle>
              <CardDescription>Service cost, daily average, growth, and utilization</CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={() => explorerQ.refetch()}>
              <ArrowUpDown className="w-4 h-4 mr-2" />
              Refresh
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {explorerQ.isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-9 w-full" />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <div className="text-sm text-muted-foreground">No results.</div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Service</TableHead>
                    <TableHead className="text-right">Total Cost</TableHead>
                    <TableHead className="text-right">Avg Daily</TableHead>
                    <TableHead className="text-right">Growth %</TableHead>
                    <TableHead className="text-right">Utilization %</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow key={r.service}>
                      <TableCell className="font-medium">{r.service}</TableCell>
                      <TableCell className="text-right">${r.totalCost.toLocaleString()}</TableCell>
                      <TableCell className="text-right">${r.avgDailyCost.toLocaleString()}</TableCell>
                      <TableCell className="text-right">
                        {r.growthPct > 0 ? "+" : ""}
                        {r.growthPct}%
                      </TableCell>
                      <TableCell className="text-right">{r.utilizationPct}%</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

