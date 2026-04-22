"use client"

import { useState } from "react"
import { AnomaliesList } from "@/components/finops/anomalies-list"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { getFinOpsDefaultRange } from "@/lib/finops/range"
import { useFinOpsAnomalies, useFinOpsMeta } from "@/hooks/use-finops-api"
import { useFinOpsStore } from "@/stores/finops-store"

export default function FinOpsAnomaliesPage() {
  const metaQ = useFinOpsMeta()
  const storeRange = useFinOpsStore((s) => s.range)
  const def = storeRange ?? metaQ.data?.range ?? getFinOpsDefaultRange()
  const [severity, setSeverity] = useState<string>("all")
  const [service, setService] = useState<string>("all")

  const q = useFinOpsAnomalies({
    from: def.from,
    to: def.to,
    severity: severity === "all" ? undefined : (severity as any),
    service: service === "all" ? undefined : service,
    limit: 40,
  })

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Filters</CardTitle>
          <CardDescription>Refine anomalies by severity and service</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select value={severity} onValueChange={setSeverity}>
            <SelectTrigger>
              <SelectValue placeholder="Severity" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All severities</SelectItem>
              <SelectItem value="high">high</SelectItem>
              <SelectItem value="medium">medium</SelectItem>
              <SelectItem value="low">low</SelectItem>
            </SelectContent>
          </Select>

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
        </CardContent>
      </Card>

      <AnomaliesList
        title="Anomalies & Alerts"
        description={`Detected deviations (${def.from} → ${def.to})`}
        data={q.data}
        loading={q.isLoading}
        limit={50}
      />
    </div>
  )
}

