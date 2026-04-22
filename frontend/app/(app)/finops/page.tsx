"use client"

import { FinOpsKpis } from "@/components/finops/finops-kpis"
import { SpendTrendChart } from "@/components/finops/charts/spend-trend-chart"
import { ServiceBreakdownChart } from "@/components/finops/charts/service-breakdown-chart"
import { CostVsUtilizationChart } from "@/components/finops/charts/cost-vs-utilization-chart"
import { AnomaliesList } from "@/components/finops/anomalies-list"
import { RecommendationsCards } from "@/components/finops/recommendations-cards"
import { getFinOpsDefaultRange } from "@/lib/finops/range"
import {
  useFinOpsAnomalies,
  useFinOpsBreakdown,
  useFinOpsMeta,
  useFinOpsRecommendations,
  useFinOpsSpendSeries,
  useFinOpsSummary,
} from "@/features/finops/api"
import { useFinOpsStore } from "@/features/finops/store"

export default function FinOpsPage() {
  const metaQ = useFinOpsMeta()
  const storeRange = useFinOpsStore((s) => s.range)
  const def = storeRange ?? metaQ.data?.range ?? getFinOpsDefaultRange()
  const summaryQ = useFinOpsSummary({ period: def.period })
  const seriesQ = useFinOpsSpendSeries({ from: def.from, to: def.to })
  const svcQ = useFinOpsBreakdown({ from: def.from, to: def.to, view: "service" })
  const utilQ = useFinOpsBreakdown({ from: def.from, to: def.to, view: "utilization" })
  const anomaliesQ = useFinOpsAnomalies({ from: def.from, to: def.to, limit: 10 })
  const recsQ = useFinOpsRecommendations({ limit: 6 })

  return (
    <div className="space-y-6">
      {summaryQ.data ? <FinOpsKpis summary={summaryQ.data} /> : null}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <SpendTrendChart
          title="Monthly Spend Trend"
          description={`Daily spend (${def.from} → ${def.to})`}
          data={seriesQ.data}
          loading={seriesQ.isLoading}
        />
        <ServiceBreakdownChart data={svcQ.data} loading={svcQ.isLoading} />
      </div>

      <CostVsUtilizationChart data={utilQ.data} loading={utilQ.isLoading} />

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <AnomaliesList data={anomaliesQ.data} loading={anomaliesQ.isLoading} />
        <RecommendationsCards data={recsQ.data} loading={recsQ.isLoading} showViewAllLink />
      </div>
    </div>
  )
}

