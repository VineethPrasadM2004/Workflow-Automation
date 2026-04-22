"use client"

import { use, useMemo } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ArrowLeft, RotateCcw, Clock, CheckCircle, XCircle, AlertCircle, Play } from "lucide-react"

import { toast } from "sonner"
import { useExecution, useRetryExecution, useRunWorkflowExecution } from "@/features/workflows/api"
import { ExecutionGraphSnapshot } from "@/components/executions/execution-graph-snapshot"

const fallbackExecutionData = {
  id: "exec-a1b2c3",
  workflow: "Cost Anomaly Detection",
  workflowId: "wf-001",
  triggerType: "Webhook",
  triggerSource: "https://api.example.com/webhooks/cost-alert",
  status: "success",
  startedAt: "2026-03-23T09:15:00Z",
  endedAt: "2026-03-23T09:15:02Z",
  duration: "2.3s",
  retryCount: 0,
  nodesSnapshot: [],
  edgesSnapshot: [],
  errorMessage: null,
}

export default function ExecutionDetailsPage(props: { params: Promise<{ id: string }> }) {
  const router = useRouter()
  const { id } = use(props.params)

  const executionQuery = useExecution(id)
  const retryMutation = useRetryExecution()
  const runMutation = useRunWorkflowExecution()

  const execution = (executionQuery.data?.execution ?? executionQuery.data ?? null) as any
  const data = execution ?? fallbackExecutionData

  const duration = useMemo(() => {
    if (!data?.startedAt || !data?.endedAt) return data?.duration ?? "-"
    const s = new Date(data.startedAt).getTime()
    const e = new Date(data.endedAt).getTime()
    const ms = Math.max(0, e - s)
    return `${(ms / 1000).toFixed(1)}s`
  }, [data?.startedAt, data?.endedAt, data?.duration])

  const statusIcon =
    data.status === "success" ? (
      <CheckCircle className="h-4 w-4" />
    ) : data.status === "failed" ? (
      <XCircle className="h-4 w-4" />
    ) : data.status === "running" ? (
      <Play className="h-4 w-4" />
    ) : (
      <AlertCircle className="h-4 w-4" />
    )

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => router.back()}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h1 className="text-xl font-semibold tracking-tight">Execution</h1>
            <p className="text-muted-foreground text-sm font-mono">{String(data.id)}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={async () => {
              try {
                await retryMutation.mutateAsync(String(data.id))
                toast.success("Retry queued")
              } catch (e) {
                toast.error((e as Error)?.message ?? "Retry failed")
              }
            }}
            disabled={retryMutation.isPending}
          >
            <RotateCcw className="mr-2 h-4 w-4" />
            Retry
          </Button>
          <Button
            onClick={async () => {
              try {
                await runMutation.mutateAsync(String(data.workflowId))
                toast.success("Execution started")
              } catch (e) {
                toast.error((e as Error)?.message ?? "Run failed")
              }
            }}
            disabled={runMutation.isPending}
          >
            <Play className="mr-2 h-4 w-4" />
            Run workflow
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Workflow</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-1">
              <p className="font-medium">{data.workflow ?? "Unknown Workflow"}</p>
              {data.workflowId ? (
                <Link className="text-sm text-muted-foreground hover:underline" href={`/builder?id=${encodeURIComponent(String(data.workflowId))}`}>
                  Open workflow
                </Link>
              ) : null}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Status</CardTitle>
          </CardHeader>
          <CardContent>
            <StatusBadge status={data.status}>
              {statusIcon}
              <span className="ml-1">{data.status}</span>
            </StatusBadge>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Duration</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-muted-foreground" />
              <span>{duration}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="graph" className="space-y-4">
        <TabsList>
          <TabsTrigger value="graph">Graph snapshot</TabsTrigger>
          <TabsTrigger value="logs">Logs</TabsTrigger>
          <TabsTrigger value="raw">Raw</TabsTrigger>
        </TabsList>

        <TabsContent value="graph" className="space-y-4">
          <ExecutionGraphSnapshot nodes={data.nodesSnapshot ?? []} edges={data.edgesSnapshot ?? []} />
        </TabsContent>

        <TabsContent value="logs" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Execution logs</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              Logs are not available in this demo view.
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="raw" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Raw JSON</CardTitle>
            </CardHeader>
            <CardContent>
              <pre className="text-xs overflow-auto whitespace-pre-wrap">{JSON.stringify(data, null, 2)}</pre>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}

