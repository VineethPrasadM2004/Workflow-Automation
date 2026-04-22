"use client"

import Link from "next/link"
import { useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import type { AnomalyRecord } from "@/lib/finops/types"
import { useGenerateFinOpsAnomalyExplanation } from "@/hooks/use-finops-api"
import { ArrowUpRight, Sparkles, Wand2 } from "lucide-react"
import { toast } from "sonner"

function sevVariant(sev: AnomalyRecord["severity"]) {
  if (sev === "high") return "destructive"
  if (sev === "medium") return "secondary"
  return "outline"
}

export function AnomaliesList(props: {
  data?: AnomalyRecord[]
  loading?: boolean
  limit?: number
  title?: string
  description?: string
}) {
  const { data, loading, limit = 8, title = "Recent Anomalies", description = "Detected spikes and deviations" } = props
  const items = (data ?? []).slice(0, limit)
  const gen = useGenerateFinOpsAnomalyExplanation()
  const [expandedId, setExpandedId] = useState<string | null>(null)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-amber-500" />
          {title}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="text-sm text-muted-foreground">No anomalies in the selected period.</div>
        ) : (
          <div className="space-y-3">
            {items.map((a) => {
              const deviationPct = ((a.actualCost - a.expectedCost) / Math.max(1, a.expectedCost)) * 100
              return (
                <div key={a.id} className="rounded-lg border border-border overflow-hidden">
                  <div className="p-3 hover:bg-muted/50 transition-colors">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-medium truncate">{a.service}</p>
                          <Badge variant={sevVariant(a.severity) as any}>{a.severity.toUpperCase()}</Badge>
                          <Badge variant="outline" className="text-muted-foreground">
                            score {a.anomalyScore}
                          </Badge>
                        </div>
                        <div className="mt-2 text-xs text-muted-foreground">
                          +{deviationPct.toFixed(0)}% vs ${a.expectedCost.toLocaleString()}
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2 sm:items-center sm:justify-end">
                        <div className="text-left sm:text-right sm:mr-2">
                          <p className="text-sm font-semibold">${a.actualCost.toLocaleString()}</p>
                          <p className="text-xs text-muted-foreground">actual</p>
                        </div>

                        <Button
                          variant="outline"
                          size="sm"
                          className="w-full sm:w-auto"
                          onClick={() =>
                            gen.mutate(
                              { id: a.id },
                              {
                                onSuccess: () => {
                                  toast.success("Explanation generated")
                                  setExpandedId(a.id)
                                },
                                onError: (e) => toast.error((e as Error).message ?? "Generate failed"),
                              }
                            )
                          }
                          disabled={gen.isPending}
                          title="Generate AI explanation"
                        >
                          <Wand2 className="w-4 h-4 mr-2" />
                          Generate
                        </Button>

                        <Button
                          variant="ghost"
                          size="sm"
                          className="w-full sm:w-auto"
                          onClick={() => setExpandedId((cur) => (cur === a.id ? null : a.id))}
                        >
                          {expandedId === a.id ? "Hide" : "View"} explanation
                        </Button>

                        {a.relatedExecutionId ? (
                          <Button asChild variant="outline" size="sm" className="w-full sm:w-auto">
                            <Link href={`/executions/${a.relatedExecutionId}`}>
                              View execution
                              <ArrowUpRight className="w-4 h-4 ml-2" />
                            </Link>
                          </Button>
                        ) : (
                          <Button variant="ghost" size="sm" className="w-full sm:w-auto" disabled>
                            No execution
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>

                  {expandedId === a.id ? (
                    <div className="border-t border-border bg-muted/40 p-3">
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-sm font-semibold">AI Explanation</p>
                        <Badge variant="outline" className="text-muted-foreground">
                          {a.severity.toUpperCase()}
                        </Badge>
                      </div>
                      <p className="mt-2 text-sm text-foreground whitespace-pre-wrap break-words">
                        {a.explanation || "No explanation yet. Click Generate to create one."}
                      </p>
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

