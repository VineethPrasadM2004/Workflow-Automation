"use client"

import { StatCard } from "@/components/stat-card"
import type { FinOpsSummary } from "@/lib/finops/types"
import { AlertTriangle, DollarSign, PiggyBank, Server, TrendingDown, TrendingUp } from "lucide-react"

export function FinOpsKpis(props: { summary: FinOpsSummary }) {
  const { summary } = props

  const changeType = summary.costChangePct > 0 ? "negative" : "positive"
  const ChangeIcon = summary.costChangePct > 0 ? TrendingUp : TrendingDown

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-6 gap-4">
      <StatCard
        title="Total Monthly Spend"
        value={`$${summary.totalMonthlySpend.toLocaleString()}`}
        change={`Period ${summary.period}`}
        changeType="neutral"
        icon={DollarSign}
      />
      <StatCard
        title="Cost Change"
        value={`${summary.costChangePct > 0 ? "+" : ""}${summary.costChangePct}%`}
        change="vs previous period"
        changeType={changeType as any}
        icon={ChangeIcon as any}
      />
      <StatCard
        title="Active Services"
        value={`${summary.activeServicesCount}`}
        change="services with spend"
        changeType="neutral"
        icon={Server}
      />
      <StatCard
        title="Idle Resources"
        value={`${summary.idleResourceCount}`}
        change="potential waste"
        changeType="negative"
        icon={Server}
        iconColor="text-red-600 dark:text-red-400"
      />
      <StatCard
        title="Anomalies"
        value={`${summary.anomalyCount}`}
        change="requires review"
        changeType="neutral"
        icon={AlertTriangle}
        iconColor="text-amber-600 dark:text-amber-400"
      />
      <StatCard
        title="Estimated Savings"
        value={`$${summary.estimatedSavings.toLocaleString()}`}
        change="opportunities detected"
        changeType="positive"
        icon={PiggyBank}
        iconColor="text-emerald-600 dark:text-emerald-400"
      />
    </div>
  )
}

