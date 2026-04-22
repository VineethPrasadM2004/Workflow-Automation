"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Search, Plus, MoreHorizontal, Copy, Trash2, Filter, FileText, Loader2 } from "lucide-react"
import { useDeleteWorkflow, useDuplicateWorkflow, useWorkflows } from "@/features/workflows/api"
import { toast } from "sonner"

type WorkflowRow = {
  id: string
  name: string
  key?: string
  updatedAt?: string
  category?: string | null
  tags?: string[] | null
}

export default function WorkflowsPage() {
  const router = useRouter()
  const [searchQuery, setSearchQuery] = useState("")
  const [activeTab, setActiveTab] = useState("all")

  const workflowsQuery = useWorkflows()
  const deleteWorkflow = useDeleteWorkflow()
  const duplicateWorkflow = useDuplicateWorkflow()

  const filteredWorkflows = useMemo(() => {
    const workflows = (workflowsQuery.data ?? []) as any[]
    const q = searchQuery.trim().toLowerCase()
    let rows = workflows
    if (q) {
      rows = rows.filter((w) => String(w?.name ?? "").toLowerCase().includes(q) || String(w?.key ?? "").toLowerCase().includes(q))
    }
    if (activeTab === "templates") {
      rows = rows.filter((w) => Boolean(w?.isTemplate))
    }
    return rows as WorkflowRow[]
  }, [workflowsQuery.data, searchQuery, activeTab])

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Workflows</h1>
          <p className="text-muted-foreground">Create and manage workflow automations</p>
        </div>
        <Button onClick={() => router.push("/builder")}>
          <Plus className="mr-2 h-4 w-4" />
          New Workflow
        </Button>
      </div>

      <Card>
        <CardHeader className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle className="text-base">All workflows</CardTitle>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search workflows..."
                  className="pl-8 w-64"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
              <Button variant="outline" size="icon">
                <Filter className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList>
              <TabsTrigger value="all">All</TabsTrigger>
              <TabsTrigger value="templates">Templates</TabsTrigger>
            </TabsList>
          </Tabs>
        </CardHeader>

        <CardContent>
          {workflowsQuery.isLoading ? (
            <div className="flex items-center justify-center py-10 text-sm text-muted-foreground">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading workflows…
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Key</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredWorkflows.map((wf) => (
                  <TableRow key={wf.id}>
                    <TableCell className="font-medium">
                      <Link className="hover:underline" href={`/builder?id=${encodeURIComponent(wf.id)}`}>
                        {wf.name}
                      </Link>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{wf.key ?? "-"}</TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon">
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onClick={() => router.push(`/builder?id=${encodeURIComponent(wf.id)}`)}
                          >
                            <FileText className="mr-2 h-4 w-4" />
                            Open
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={async () => {
                              try {
                                await duplicateWorkflow.mutateAsync(String(wf.id))
                                toast.success("Workflow duplicated")
                              } catch (e) {
                                toast.error((e as Error)?.message ?? "Duplicate failed")
                              }
                            }}
                          >
                            <Copy className="mr-2 h-4 w-4" />
                            Duplicate
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className="text-destructive"
                            onClick={async () => {
                              try {
                                await deleteWorkflow.mutateAsync(String(wf.id))
                                toast.success("Workflow deleted")
                              } catch (e) {
                                toast.error((e as Error)?.message ?? "Delete failed")
                              }
                            }}
                          >
                            <Trash2 className="mr-2 h-4 w-4" />
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
                {filteredWorkflows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={3} className="text-center text-sm text-muted-foreground py-10">
                      No workflows found.
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

