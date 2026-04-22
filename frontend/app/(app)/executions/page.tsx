"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { StatusBadge } from "@/components/status-badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { useIsMobile } from "@/components/ui/use-mobile"
import { Search, Filter, RefreshCw, Clock, ExternalLink, ChevronRight } from "lucide-react"

import { useExecutions } from "@/features/workflows/api"

export default function ExecutionsPage() {
  const [searchQuery, setSearchQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")
  const [selectedExecutionId, setSelectedExecutionId] = useState<string | null>(null)
  const isMobile = useIsMobile()

  const executionsQuery = useExecutions({ q: searchQuery, status: statusFilter === "all" ? undefined : statusFilter })
  const executions = useMemo(() => (executionsQuery.data?.items ?? []) as any[], [executionsQuery.data?.items])

  const selected = useMemo(() => {
    if (!selectedExecutionId) return null
    return executions.find((e) => String(e.id) === String(selectedExecutionId)) ?? null
  }, [executions, selectedExecutionId])

  const content = (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Executions</h1>
          <p className="text-muted-foreground">Observe workflow runs and troubleshoot failures</p>
        </div>
        <Button
          variant="outline"
          onClick={() => executionsQuery.refetch()}
          disabled={executionsQuery.isFetching}
        >
          <RefreshCw className={`mr-2 h-4 w-4 ${executionsQuery.isFetching ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      <Card>
        <CardHeader className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:w-80">
              <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search executions..."
                className="pl-8"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-2">
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-44">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="queued">Queued</SelectItem>
                  <SelectItem value="running">Running</SelectItem>
                  <SelectItem value="success">Success</SelectItem>
                  <SelectItem value="failed">Failed</SelectItem>
                </SelectContent>
              </Select>
              <Button variant="outline" size="icon">
                <Filter className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Execution</TableHead>
                <TableHead>Workflow</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Started</TableHead>
                <TableHead className="text-right">Open</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {executions.map((e) => (
                <TableRow
                  key={String(e.id)}
                  className={isMobile ? "cursor-pointer" : ""}
                  onClick={() => (isMobile ? setSelectedExecutionId(String(e.id)) : undefined)}
                >
                  <TableCell className="font-mono text-xs">{String(e.id).slice(0, 8)}</TableCell>
                  <TableCell>{e.workflow ?? "Unknown Workflow"}</TableCell>
                  <TableCell>
                    <StatusBadge status={e.status}>{e.status}</StatusBadge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    <div className="flex items-center gap-2">
                      <Clock className="h-3 w-3" />
                      {e.startedAt ? new Date(e.startedAt).toLocaleString() : "-"}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button variant="ghost" size="icon" asChild>
                      <Link href={`/executions/${encodeURIComponent(String(e.id))}`}>
                        <ExternalLink className="h-4 w-4" />
                      </Link>
                    </Button>
                    {isMobile ? <ChevronRight className="inline-block ml-2 h-4 w-4 text-muted-foreground" /> : null}
                  </TableCell>
                </TableRow>
              ))}
              {executions.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-sm text-muted-foreground py-10">
                    No executions found.
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )

  if (!isMobile) return content

  return (
    <>
      {content}
      <Sheet open={Boolean(selectedExecutionId)} onOpenChange={(v) => (!v ? setSelectedExecutionId(null) : undefined)}>
        <SheetContent side="right" className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Execution</SheetTitle>
            <SheetDescription>Quick details</SheetDescription>
          </SheetHeader>
          <div className="mt-4 space-y-3 text-sm">
            <div><span className="text-muted-foreground">ID:</span> <span className="font-mono">{selected?.id ?? "-"}</span></div>
            <div><span className="text-muted-foreground">Workflow:</span> {selected?.workflow ?? "-"}</div>
            <div><span className="text-muted-foreground">Status:</span> {selected?.status ?? "-"}</div>
            <Button className="w-full" asChild disabled={!selected}>
              <Link href={selected ? `/executions/${encodeURIComponent(String(selected.id))}` : "/executions"}>
                Open details
                <ExternalLink className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}

