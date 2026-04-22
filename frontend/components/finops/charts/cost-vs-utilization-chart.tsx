"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import type { BreakdownPoint } from "@/lib/finops/types"
import { ResponsiveContainer, ScatterChart, Scatter, CartesianGrid, Tooltip, XAxis, YAxis, ZAxis } from "recharts"

export function CostVsUtilizationChart(props: {
  title?: string
  description?: string
  data?: BreakdownPoint[]
  loading?: boolean
}) {
  const { title = "Cost vs Utilization", description = "High cost + low utilization often indicates waste", data, loading } = props

  const points =
    data?.map((d) => ({
      name: d.key,
      cost: d.cost,
      utilization: d.utilization ?? 0,
    })) ?? []

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="h-[260px]">
          {loading ? (
            <Skeleton className="h-full w-full" />
          ) : points.length === 0 ? (
            <div className="h-full grid place-items-center text-sm text-muted-foreground">No utilization data.</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ left: 8, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis
                  type="number"
                  dataKey="utilization"
                  tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }}
                  tickFormatter={(v) => `${v}%`}
                  name="Utilization"
                />
                <YAxis
                  type="number"
                  dataKey="cost"
                  tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }}
                  tickFormatter={(v) => `$${Math.round(Number(v) / 1000)}k`}
                  name="Cost"
                />
                <ZAxis type="number" dataKey="cost" range={[80, 520]} />
                <Tooltip
                  cursor={{ strokeDasharray: "3 3" }}
                  contentStyle={{
                    backgroundColor: "hsl(var(--popover))",
                    borderColor: "hsl(var(--border))",
                    borderRadius: "8px",
                    color: "hsl(var(--popover-foreground))",
                  }}
                  itemStyle={{ color: "hsl(var(--popover-foreground))" }}
                  labelStyle={{ color: "hsl(var(--popover-foreground))" }}
                  formatter={(value: number, name: string) => {
                    if (name === "cost") return [`$${Number(value ?? 0).toLocaleString()}`, "Cost"]
                    if (name === "utilization") return [`${Number(value ?? 0).toFixed(1)}%`, "Utilization"]
                    return [String(value), name]
                  }}
                  labelFormatter={() => ""}
                />
                <Scatter data={points} fill="hsl(var(--chart-4))" />
              </ScatterChart>
            </ResponsiveContainer>
          )}
        </div>
        <div className="mt-3 text-xs text-muted-foreground">
          Tip: items in the bottom-right quadrant (low utilization, high cost) are your fastest savings wins.
        </div>
      </CardContent>
    </Card>
  )
}

