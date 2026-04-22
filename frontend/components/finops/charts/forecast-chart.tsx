"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import type { ForecastRecord } from "@/lib/finops/types"
import { ResponsiveContainer, LineChart, Line, CartesianGrid, XAxis, YAxis, Tooltip, Legend } from "recharts"

export function ForecastChart(props: {
  data?: ForecastRecord[]
  loading?: boolean
  title?: string
  description?: string
}) {
  const { data, loading, title = "Forecasted Monthly Spend", description = "Next months projection with confidence" } = props

  const series = (data ?? []).reduce((acc, r) => {
    const cur = acc.get(r.period) ?? { period: r.period, predicted: 0, confidence: 0, n: 0 }
    cur.predicted += r.predictedCost
    cur.confidence += r.confidence
    cur.n += 1
    acc.set(r.period, cur)
    return acc
  }, new Map<string, any>())

  const points = [...series.values()]
    .map((p) => ({
      period: p.period,
      predicted: Math.round(p.predicted),
      confidence: p.n ? p.confidence / p.n : 0,
    }))
    .sort((a, b) => a.period.localeCompare(b.period))

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="h-[280px]">
          {loading ? (
            <Skeleton className="h-full w-full" />
          ) : points.length === 0 ? (
            <div className="h-full grid place-items-center text-sm text-muted-foreground">No forecast data.</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={points} margin={{ left: 8, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                <XAxis dataKey="period" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }} />
                <YAxis
                  tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }}
                  tickFormatter={(v) => `$${Math.round(Number(v) / 1000)}k`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "hsl(var(--popover))",
                    borderColor: "hsl(var(--border))",
                    borderRadius: "8px",
                    color: "hsl(var(--popover-foreground))",
                  }}
                  itemStyle={{ color: "hsl(var(--popover-foreground))" }}
                  labelStyle={{ color: "hsl(var(--popover-foreground))" }}
                  formatter={(value: number, name: string) => {
                    if (name === "predicted") return [`$${Number(value ?? 0).toLocaleString()}`, "Predicted"]
                    if (name === "confidence") return [`${Math.round(Number(value ?? 0) * 100)}%`, "Confidence"]
                    return [String(value), name]
                  }}
                />
                <Legend />
                <Line type="monotone" dataKey="predicted" stroke="hsl(var(--chart-1))" strokeWidth={2.5} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
        {!loading && points.length > 0 ? (
          <div className="mt-3 text-xs text-muted-foreground">
            Confidence: {Math.round((points[points.length - 1]?.confidence ?? 0) * 100)}%
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}

