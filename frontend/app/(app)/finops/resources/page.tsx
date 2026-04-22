"use client"

import Link from "next/link"
import { useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useFinOpsResources } from "@/hooks/use-finops-api"
import { ArrowUpRight } from "lucide-react"

export default function FinOpsResourcesPage() {
  const [environment, setEnvironment] = useState<string>("all")
  const [team, setTeam] = useState<string>("all")

  const q = useFinOpsResources({
    environment: environment === "all" ? undefined : environment,
    team: team === "all" ? undefined : team,
    limit: 60,
  })

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Resource Insights</CardTitle>
          <CardDescription>Idle/underutilized resources with recommendations</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Idle / Underutilized Resources</CardTitle>
          <CardDescription>Sorted by idle percentage</CardDescription>
        </CardHeader>
        <CardContent>
          {q.isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 10 }).map((_, i) => (
                <Skeleton key={i} className="h-9 w-full" />
              ))}
            </div>
          ) : (q.data ?? []).length === 0 ? (
            <div className="text-sm text-muted-foreground">No resources found.</div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Resource</TableHead>
                    <TableHead>Service</TableHead>
                    <TableHead>Env</TableHead>
                    <TableHead className="text-right">Cost</TableHead>
                    <TableHead className="text-right">CPU</TableHead>
                    <TableHead className="text-right">Memory</TableHead>
                    <TableHead className="text-right">Idle %</TableHead>
                    <TableHead>Recommendation</TableHead>
                    <TableHead></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(q.data ?? []).map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="min-w-[12rem]">
                        <p className="font-medium">{r.name}</p>
                        <p className="text-xs text-muted-foreground font-mono">{r.id}</p>
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">{r.service}</Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{r.environment}</Badge>
                      </TableCell>
                      <TableCell className="text-right">${r.cost.toLocaleString()}</TableCell>
                      <TableCell className="text-right">{r.cpuUtilization}%</TableCell>
                      <TableCell className="text-right">{r.memoryUtilization}%</TableCell>
                      <TableCell className="text-right">
                        <span
                          className={
                            r.idlePercentage >= 75
                              ? "text-red-600 dark:text-red-400 font-semibold"
                              : r.idlePercentage >= 55
                                ? "text-amber-600 dark:text-amber-400 font-semibold"
                                : ""
                          }
                        >
                          {r.idlePercentage}%
                        </span>
                      </TableCell>
                      <TableCell className="min-w-[14rem] text-sm text-muted-foreground">
                        {r.recommendation ?? "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        {r.relatedExecutionId ? (
                          <Button asChild size="sm" variant="outline">
                            <Link href={`/executions/${r.relatedExecutionId}`}>
                              Execution
                              <ArrowUpRight className="w-4 h-4 ml-2" />
                            </Link>
                          </Button>
                        ) : (
                          <Button size="sm" variant="ghost" disabled>
                            No execution
                          </Button>
                        )}
                      </TableCell>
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

