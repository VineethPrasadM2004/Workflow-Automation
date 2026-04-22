"use client"

import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { getFinOpsDefaultRange } from "@/lib/finops/range"
import { useFinOpsBudgets, useFinOpsMeta } from "@/hooks/use-finops-api"
import { useFinOpsStore } from "@/stores/finops-store"

export default function FinOpsBudgetsPage() {
  const metaQ = useFinOpsMeta()
  const storeRange = useFinOpsStore((s) => s.range)
  const def = storeRange ?? metaQ.data?.range ?? getFinOpsDefaultRange()
  const q = useFinOpsBudgets({ period: def.period })

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Budget Tracking</CardTitle>
          <CardDescription>Monthly budgets with threshold alerts and predicted overruns</CardDescription>
        </CardHeader>
        <CardContent>
          {q.isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : (q.data ?? []).length === 0 ? (
            <div className="text-sm text-muted-foreground">No budgets configured.</div>
          ) : (
            <div className="space-y-3">
              {(q.data ?? []).map((b) => (
                <div key={b.id} className="rounded-xl border border-border p-4 bg-card">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-medium">{b.name}</div>
                      <div className="text-sm text-muted-foreground">Period: {b.period}</div>
                    </div>
                    <Badge variant={b.status === "at_risk" ? "destructive" : b.status === "warning" ? "secondary" : "outline"}>
                      {b.status}
                    </Badge>
                  </div>
                  <div className="mt-3 text-sm text-muted-foreground">
                    Budget: ${b.budget.toLocaleString()} • Spend: ${b.currentSpend.toLocaleString()} • Forecast: $
                    {b.forecastSpend.toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

