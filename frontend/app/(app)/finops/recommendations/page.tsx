"use client"

import { RecommendationsCards } from "@/components/finops/recommendations-cards"
import { useFinOpsRecommendations } from "@/hooks/use-finops-api"

export default function FinOpsRecommendationsPage() {
  const q = useFinOpsRecommendations({ limit: 50 })

  return (
    <div className="space-y-6">
      <RecommendationsCards
        title="Optimization Recommendations"
        description="Actionable suggestions across idle resources, overprovisioning, anomalies, and forecast risks"
        data={q.data}
        loading={q.isLoading}
        limit={50}
        showViewAllLink={false}
      />
    </div>
  )
}

