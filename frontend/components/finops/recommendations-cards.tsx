"use client"

import Link from "next/link"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import type { RecommendationRecord } from "@/lib/finops/types"
import { useGenerateFinOpsRecommendationDetails } from "@/hooks/use-finops-api"
import { ArrowRight, ArrowUpRight, Lightbulb, Wand2 } from "lucide-react"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { toast } from "sonner"

function priorityVariant(p: RecommendationRecord["priority"]) {
  if (p === "high") return "destructive"
  if (p === "medium") return "secondary"
  return "outline"
}

export function RecommendationsCards(props: {
  data?: RecommendationRecord[]
  loading?: boolean
  title?: string
  description?: string
  limit?: number
  showViewAllLink?: boolean
}) {
  const { data, loading, title = "Recommendations", description = "AI-driven optimization insights", limit = 6, showViewAllLink } = props
  const items = (data ?? []).slice(0, limit)
  const gen = useGenerateFinOpsRecommendationDetails()

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="text-base flex items-center gap-2">
              <Lightbulb className="w-4 h-4 text-amber-500" />
              {title}
            </CardTitle>
            <CardDescription>{description}</CardDescription>
          </div>
          {showViewAllLink ? (
            <Button asChild variant="ghost" size="sm" className="shrink-0">
              <Link href="/finops/recommendations">
                View all
                <ArrowRight className="w-4 h-4 ml-2" />
              </Link>
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-24 w-full" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="text-sm text-muted-foreground">No recommendations right now.</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {items.map((r) => (
              <div
                key={r.id}
                className="p-4 rounded-lg border border-border hover:bg-muted/50 transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={priorityVariant(r.priority) as any}>{r.priority.toUpperCase()}</Badge>
                      <Badge variant="outline" className="text-muted-foreground">
                        {r.type.replace("-", " ")}
                      </Badge>
                      <Badge variant="secondary">{r.service}</Badge>
                    </div>
                    <p className="font-medium mt-2">{r.title}</p>
                    <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{r.message}</p>
                    {(r as any)?.details?.ai?.summary ? (
                      <div className="mt-2">
                        <Badge variant="outline" className="text-muted-foreground">AI</Badge>
                        <p className="text-sm mt-2">{String((r as any).details.ai.summary)}</p>
                        <Accordion type="single" collapsible className="mt-2">
                          <AccordionItem value="ai-steps">
                            <AccordionTrigger className="py-2 text-sm">View suggested steps</AccordionTrigger>
                            <AccordionContent className="text-sm text-muted-foreground">
                              <ol className="list-decimal pl-5 space-y-1">
                                {Array.isArray((r as any).details.ai.steps)
                                  ? (r as any).details.ai.steps.slice(0, 6).map((s: any, idx: number) => (
                                      <li key={idx}>{String(s)}</li>
                                    ))
                                  : null}
                              </ol>
                              <div className="mt-3 flex flex-wrap gap-2">
                                {(r as any).details.ai.riskLevel ? (
                                  <Badge variant="secondary">Risk: {String((r as any).details.ai.riskLevel)}</Badge>
                                ) : null}
                                {(r as any).details.ai.confidence !== undefined ? (
                                  <Badge variant="outline" className="text-muted-foreground">
                                    Confidence: {Math.round(Number((r as any).details.ai.confidence) * 100)}%
                                  </Badge>
                                ) : null}
                              </div>
                            </AccordionContent>
                          </AccordionItem>
                        </Accordion>
                      </div>
                    ) : null}
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                      Save ${r.estimatedSavings.toLocaleString()}/mo
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-col sm:flex-row gap-2 sm:items-center sm:justify-end">
                  <Button variant="outline" size="sm" className="w-full sm:w-auto">
                    Simulate
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full sm:w-auto"
                    onClick={() =>
                      gen.mutate(
                        { id: r.id },
                        {
                          onSuccess: () => toast.success("AI details generated"),
                          onError: (e) => toast.error((e as Error).message ?? "Generate failed"),
                        }
                      )
                    }
                    disabled={gen.isPending}
                    title="Generate AI details"
                  >
                    <Wand2 className="w-4 h-4 mr-2" />
                    Generate
                  </Button>
                  {r.relatedExecutionId ? (
                    <Button asChild variant="outline" size="sm" className="w-full sm:w-auto">
                      <Link href={`/executions/${r.relatedExecutionId}`}>
                        Related execution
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
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

