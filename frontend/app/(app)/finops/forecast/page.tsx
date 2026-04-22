"use client"

import { ForecastChart } from "@/components/finops/charts/forecast-chart"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { getFinOpsDefaultRange } from "@/lib/finops/range"
import { useFinOpsForecast, useFinOpsMeta, useFinOpsSummary } from "@/hooks/use-finops-api"
import { useFinOpsStore } from "@/stores/finops-store"

export default function FinOpsForecastPage() {
  const metaQ = useFinOpsMeta()
  const storeRange = useFinOpsStore((s) => s.range)
  const def = storeRange ?? metaQ.data?.range ?? getFinOpsDefaultRange()
  const summaryQ = useFinOpsSummary({ period: def.period })
  const forecastQ = useFinOpsForecast({ period: def.period })

  const budgetsAtRisk =
    (summaryQ.data?.costChangePct ?? 0) >= 8 || (summaryQ.data?.anomalyCount ?? 0) >= 6

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <ForecastChart data={forecastQ.data} loading={forecastQ.isLoading} />
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Forecast Signals</CardTitle>
            <CardDescription>Risk indicators based on trend and anomalies</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-sm text-muted-foreground">Cost change (MoM)</div>
              <Badge variant={(summaryQ.data?.costChangePct ?? 0) >= 8 ? "destructive" : "outline"}>
                {(summaryQ.data?.costChangePct ?? 0).toFixed(1)}%
              </Badge>
            </div>
            <div className="flex items-center justify-between">
              <div className="text-sm text-muted-foreground">Anomalies detected</div>
              <Badge variant={(summaryQ.data?.anomalyCount ?? 0) >= 6 ? "destructive" : "outline"}>
                {summaryQ.data?.anomalyCount ?? 0}
              </Badge>
            </div>
            <div className="pt-2 text-sm text-muted-foreground">
              {budgetsAtRisk
                ? "Budgets may be at risk this period. Consider reviewing recommendations."
                : "Forecast looks stable for the selected period."}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

