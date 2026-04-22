"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import type { BreakdownPoint } from "@/lib/finops/types"
import { BarChart, Bar, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"

export function ServiceBreakdownChart(props: {
  title?: string
  description?: string
  data?: BreakdownPoint[]
  loading?: boolean
}) {
  const { title = "Service-wise Cost Distribution", description = "Top services by total cost", data, loading } = props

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
          ) : !data || data.length === 0 ? (
            <div className="h-full grid place-items-center text-sm text-muted-foreground">No breakdown data.</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} layout="vertical" margin={{ left: 8, right: 16 }}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }}
                  tickFormatter={(v) => `$${Math.round(Number(v) / 1000)}k`}
                />
                <YAxis type="category" dataKey="key" tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 12 }} width={80} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "hsl(var(--popover))",
                    borderColor: "hsl(var(--border))",
                    borderRadius: "8px",
                    color: "hsl(var(--popover-foreground))",
                  }}
                  itemStyle={{ color: "hsl(var(--popover-foreground))" }}
                  labelStyle={{ color: "hsl(var(--popover-foreground))" }}
                  formatter={(value: number) => [`$${Number(value ?? 0).toLocaleString()}`, "Cost"]}
                />
                <Bar dataKey="cost" fill="hsl(var(--chart-2))" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

