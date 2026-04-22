"use client"

import { useEffect, useCallback, useRef, useState } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import { CustomNodesProvider } from "@/lib/custom-nodes-context"
import { WorkflowCanvas } from "@/components/workflow/workflow-canvas"
import { ValidationDrawer } from "@/components/workflow/validation-drawer"
import { ImportExportDialog } from "@/components/workflow/import-export-dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { StatusBadge } from "@/components/status-badge"
import {
  useBuilderStore,
  type DiagramType,
  type ValidationIssue,
  normalizeDiagramType,
  diagramTypeShortLabel,
  isUmlLikeDiagramType,
} from "@/stores/builder-store"
import {
  useWorkflow,
  useValidateWorkflow,
  useRunWorkflowExecution,
  useCreateWorkflow,
  useCloneWorkflow,
} from "@/features/workflows/api"
import {
  Save,
  Play,
  CheckCircle,
  ChevronDown,
  FileDown,
  FileUp,
  Copy,
  FileText,
  Loader2,
  AlertCircle,
  Undo2,
  Redo2,
  Sparkles,
  PanelLeft,
} from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { toast } from "sonner"
import type { Node, Edge } from "@xyflow/react"
import { validateWorkflowGraph } from "@/lib/workflow-validation"
import { normalizeWorkflowNode, refreshEdgesHandles } from "@/lib/workflow-graph"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useQueryClient } from "@tanstack/react-query"
import { BuilderAiDialog } from "@/components/workflow/builder-ai-dialog"

export function BuilderPageClient() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const workflowId = searchParams.get("id")
  const cloneId = searchParams.get("clone")
  const chooseDiagram = searchParams.get("chooseDiagram") === "1"
  const queryClient = useQueryClient()

  const {
    workflow,
    nodes,
    edges,
    hasUnsavedChanges,
    lastSavedAt,
    validation,
    validationDrawerOpen,
    setWorkflow,
    setNodes,
    setEdges,
    setValidationDrawerOpen,
    markSaved,
    reset,
    undo,
    redo,
    history,
    historyIndex,
  } = useBuilderStore()

  const [importExportOpen, setImportExportOpen] = useState(false)
  const [importExportMode, setImportExportMode] = useState<"import" | "export">("export")
  const [isSaving, setIsSaving] = useState(false)
  const [exportingPdf, setExportingPdf] = useState(false)
  const [builderAiOpen, setBuilderAiOpen] = useState(false)
  const showNodeLibrary = useBuilderStore((s) => s.showNodeLibrary)
  const setShowNodeLibrary = useBuilderStore((s) => s.setShowNodeLibrary)
  const umlRelationTool = useBuilderStore((s) => s.umlRelationTool)
  const setUmlRelationTool = useBuilderStore((s) => s.setUmlRelationTool)

  const { data: workflowData, isLoading: loadingWorkflow } = useWorkflow(workflowId ?? cloneId)
  const validateWorkflow = useValidateWorkflow()
  const runWorkflowExecution = useRunWorkflowExecution(workflowId)
  const createWorkflow = useCreateWorkflow()
  const cloneWorkflow = useCloneWorkflow(cloneId)

  /** Only replace canvas state when opening a workflow the first time — not on every query refetch (which was clearing edges after drags). */
  const hydratedServerWorkflowId = useRef<string | null>(null)
  useEffect(() => {
    hydratedServerWorkflowId.current = null
  }, [workflowId, cloneId])

  useEffect(() => {
    if (!workflowData || typeof workflowData !== "object" || !("id" in workflowData)) return
    const w = workflowData as {
      id: string
      key: string
      name: string
      description?: string
      category?: string
      tags: string[]
      diagramType?: DiagramType
      nodes?: unknown
      edges?: unknown
    }
    if (hydratedServerWorkflowId.current === w.id) return
    hydratedServerWorkflowId.current = w.id

    const rawNodes = Array.isArray(w.nodes) ? (w.nodes as Node[]) : []
    const normalizedNodes = rawNodes.map((n) => normalizeWorkflowNode(n))
    const rawEdges = Array.isArray(w.edges) ? (w.edges as Edge[]) : []
    const refreshedEdges = refreshEdgesHandles(normalizedNodes as any, rawEdges)

    setWorkflow({
      id: w.id,
      key: w.key,
      name: w.name,
      description: w.description,
      category: w.category,
      tags: w.tags ?? [],
      diagramType: normalizeDiagramType(w.diagramType),
      status: "draft",
      publishedVersion: 0,
    })
    setNodes(normalizedNodes)
    setEdges(refreshedEdges)
    useBuilderStore.setState({ hasUnsavedChanges: false })
  }, [workflowData, setWorkflow, setNodes, setEdges])

  const hasCloned = useRef(false)
  useEffect(() => {
    if (!cloneId || hasCloned.current) return
    hasCloned.current = true
    cloneWorkflow.mutate(undefined, {
      onSuccess: (w) => {
        if (w?.id) router.replace(`/builder?id=${w.id}`)
      },
    })
  }, [cloneId, cloneWorkflow, router])

  const handleSaveWorkflow = useCallback(async () => {
    if (!workflow) return
    setIsSaving(true)
    try {
      let wid = workflowId ?? (workflow as { id?: string }).id
      if (!wid) {
        const created = await createWorkflow.mutateAsync({
          name: workflow.name,
          key: workflow.key,
          description: workflow.description,
          category: workflow.category,
          tags: workflow.tags,
          diagramType: workflow.diagramType,
        })
        if (!created?.id) {
          toast.error("Failed to create workflow")
          return
        }
        wid = created.id
        window.history.replaceState(null, "", `/builder?id=${wid}`)
        useBuilderStore.setState((s) => ({ workflow: s.workflow ? { ...s.workflow, id: wid } : null }))
      }
      const res = await fetch(`/api/workflows/${wid}/save`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nodes,
          edges,
          diagramType: workflow.diagramType,
          name: workflow.name,
          description: (() => {
            const base = (workflow.description ?? "").trim()
            const ov = (useBuilderStore.getState().aiOverview ?? "").trim()
            if (!ov) return workflow.description
            // Persist overview without needing a schema change.
            // Architecture and Class diagrams should not share the same marker/content.
            const dt = normalizeDiagramType(workflow.diagramType)
            const marker = isUmlLikeDiagramType(dt) ? "Class diagram notes:" : "Architecture overview:"
            if (base.includes(marker)) return base
            return [base, `${marker}\n${ov}`].filter(Boolean).join("\n\n")
          })(),
          category: workflow.category,
          tags: workflow.tags,
        }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error((err as { error?: string }).error ?? "Failed to save")
      }
      markSaved()
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["workflow", wid] }),
        queryClient.invalidateQueries({ queryKey: ["workflows"] }),
      ])
      toast.success("Workflow saved")
    } catch (e) {
      toast.error((e as Error).message ?? "Failed to save")
    } finally {
      setIsSaving(false)
    }
  }, [workflow, workflowId, nodes, edges, createWorkflow, markSaved, queryClient])

  const handleCreateWorkflow = useCallback(async () => {
    if (!workflow) return
    const name = workflow.name?.trim() ?? ""
    if (!name || name.toLowerCase() === "untitled workflow") {
      toast.error("Enter a workflow name to continue")
      return
    }
    try {
      const created = await createWorkflow.mutateAsync({
        name,
        key: workflow.key,
        description: workflow.description,
        category: workflow.category,
        tags: workflow.tags,
        diagramType: workflow.diagramType,
      })
      if (!created?.id) {
        toast.error("Failed to create workflow")
        return
      }
      useBuilderStore.setState((s) => ({ workflow: s.workflow ? { ...s.workflow, id: created.id } : null }))
      router.replace(`/builder?id=${created.id}&chooseDiagram=1`)
      toast.success("Workflow created. Choose a diagram type to continue.")
    } catch (e) {
      toast.error((e as Error).message ?? "Failed to create workflow")
    }
  }, [workflow, createWorkflow, router])

  const persistDiagramType = useCallback(
    async (next: DiagramType) => {
      if (!workflow) return
      setWorkflow({ ...workflow, diagramType: next })
      useBuilderStore.setState({ hasUnsavedChanges: true })

      const wid = workflowId ?? workflow.id
      if (!wid) return
      try {
        const res = await fetch(`/api/workflows/${wid}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ diagramType: next }),
        })
        if (!res.ok) {
          const err = await res.json().catch(() => ({}))
          throw new Error((err as { error?: string }).error ?? "Failed to update diagram type")
        }
        await queryClient.invalidateQueries({ queryKey: ["workflow", wid] })
      } catch (e) {
        toast.error((e as Error).message ?? "Failed to update diagram type")
      }
    },
    [workflow, workflowId, setWorkflow, queryClient]
  )

  const handleChooseDiagramType = useCallback(
    async (next: DiagramType) => {
      await persistDiagramType(next)
      if (workflowId ?? workflow?.id) router.replace(`/builder?id=${workflowId ?? workflow?.id}`)
      toast.success(`${diagramTypeShortLabel(next)} selected`)
    },
    [persistDiagramType, router, workflowId, workflow?.id]
  )

  useEffect(() => {
    if (!workflowId) {
      reset()
      setWorkflow({
        key: `workflow-${Date.now()}`,
        name: "Untitled Workflow",
        description: "",
        category: "",
        tags: [],
        diagramType: "architecture_system",
        status: "draft",
        version: 1,
        publishedVersion: 0,
      })
      setNodes([])
      setEdges([])
    }
  }, [workflowId, reset, setWorkflow, setNodes, setEdges])

  const handleValidate = useCallback(async () => {
    const wid = workflowId ?? workflow?.id
    let result: { valid: boolean; errors: ValidationIssue[]; warnings: ValidationIssue[] }
    if (wid) {
      try {
        const apiResult = await validateWorkflow.mutateAsync({ workflowId: wid, nodes, edges })
        result = {
          valid: apiResult.valid,
          errors: apiResult.errors,
          warnings: (apiResult.warnings ?? []) as ValidationIssue[],
        }
      } catch (e) {
        toast.error((e as Error).message ?? "Validation failed")
        return
      }
    } else {
      result = validateWorkflowGraph(
        nodes,
        edges.map((e) => ({ source: e.source, target: e.target }))
      )
    }
    useBuilderStore.setState({
      validation: result,
      validationDrawerOpen: true,
    })
    if (result.valid && result.errors.length === 0) toast.success("Validation passed")
    else toast.error(`Validation failed: ${result.errors.length} error(s)`)
  }, [workflowId, workflow?.id, nodes, edges, validateWorkflow])

  const handleExportPdf = useCallback(async () => {
    const wid = workflowId ?? workflow?.id
    if (!wid) {
      toast.error("Save workflow first to export PDF")
      return
    }
    try {
      setExportingPdf(true)
      const res = await fetch(`/api/workflows/${wid}/export-pdf`, { method: "POST" })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error((err as { error?: string }).error ?? "Failed to export PDF")
      }
      // Download from backend stream endpoint.
      window.open(`/api/workflows/${wid}/pdf`, "_blank", "noopener,noreferrer")
      toast.success("PDF exported")
    } catch (e) {
      toast.error((e as Error).message ?? "PDF export failed")
    } finally {
      setExportingPdf(false)
    }
  }, [workflowId, workflow?.id])

  const handleTestRun = useCallback(
    async (triggerPayload?: Record<string, unknown>) => {
      const wid = workflowId ?? workflow?.id
      if (!wid) {
        toast.error("Save draft first to test")
        return
      }
      try {
        const result = await runWorkflowExecution.mutateAsync({
          triggerType: "manual",
          triggerPayload: triggerPayload ?? {},
        })
        const executionId = (result as any)?.data?.id
        toast.success("Execution started")
        if (executionId) router.push(`/executions/${executionId}`)
      } catch (e) {
        toast.error((e as Error).message ?? "Test run failed")
      }
    },
    [workflowId, workflow?.id, runWorkflowExecution, router]
  )

  const handleFocusNode = useCallback((nodeId: string) => {
    useBuilderStore.setState({ selectedNodeId: nodeId })
  }, [])

  const isLoading = workflowId ? loadingWorkflow : false

  useEffect(() => {
    const fn = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) e.preventDefault()
    }
    window.addEventListener("beforeunload", fn)
    return () => window.removeEventListener("beforeunload", fn)
  }, [hasUnsavedChanges])

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-7.5rem)]">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="px-3 sm:px-4 lg:px-6 pt-3 sm:pt-4 lg:pt-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between pb-4 border-b border-border mb-4 gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-4 flex-1 min-w-0">
            <Input
              value={workflow?.name ?? ""}
              onChange={(e) => {
                setWorkflow(workflow ? { ...workflow, name: e.target.value } : null)
                useBuilderStore.setState({ hasUnsavedChanges: true })
              }}
              className="w-full sm:w-80 font-medium border-0 bg-transparent px-0 text-lg h-auto focus-visible:ring-0"
              placeholder="Workflow name"
            />
            <div className="flex items-center gap-2">
              <div className="inline-flex items-center rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-xs font-medium text-foreground">
                {diagramTypeShortLabel(normalizeDiagramType(workflow?.diagramType))}
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-8"
                onClick={() => {
                  const wid = workflowId ?? workflow?.id
                  if (!wid) return
                  router.push(`/builder?id=${wid}&chooseDiagram=1`)
                }}
              >
                Change
              </Button>
            </div>
            <Button
              type="button"
              variant={showNodeLibrary ? "secondary" : "outline"}
              size="sm"
              onClick={() => setShowNodeLibrary(!showNodeLibrary)}
              className="gap-2"
              title={showNodeLibrary ? "Hide node library" : "Show node library"}
            >
              <PanelLeft className="w-4 h-4" />
              Nodes
            </Button>
            <StatusBadge status={"draft"} />
            {hasUnsavedChanges && (
              <span className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1">
                <AlertCircle className="w-3 h-3" />
                Unsaved changes
              </span>
            )}
            {lastSavedAt && !hasUnsavedChanges && (
              <span className="text-xs text-muted-foreground">Saved {new Date(lastSavedAt).toLocaleTimeString()}</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="ghost"
              size="icon"
              onClick={undo}
              disabled={!history.length || historyIndex <= 0}
              title="Undo (Ctrl+Z)"
            >
              <Undo2 className="w-4 h-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={redo}
              disabled={!history.length || historyIndex >= history.length - 1}
              title="Redo (Ctrl+Y)"
            >
              <Redo2 className="w-4 h-4" />
            </Button>
            <Button variant="outline" size="sm" onClick={handleSaveWorkflow} disabled={!hasUnsavedChanges || isSaving}>
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />}
              Save
            </Button>
            <Button variant="outline" size="sm" onClick={handleValidate} disabled={validateWorkflow.isPending}>
              {validateWorkflow.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
              ) : (
                <CheckCircle className="w-4 h-4 mr-2" />
              )}
              Validate
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setBuilderAiOpen(true)}
              disabled={validateWorkflow.isPending || isSaving || exportingPdf}
              title="Generate a workflow using Gemini"
            >
              <Sparkles className="w-4 h-4 mr-2" />
              AI Generate
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportPdf}
              disabled={exportingPdf || !(workflowId ?? workflow?.id) || hasUnsavedChanges}
              title={
                !(workflowId ?? workflow?.id)
                  ? "Save workflow first"
                  : hasUnsavedChanges
                    ? "Save workflow to export latest changes"
                    : undefined
              }
            >
              {exportingPdf ? (
                <Loader2 className="w-4 h-4 animate-spin mr-2" />
              ) : (
                <FileText className="w-4 h-4 mr-2" />
              )}
              Export PDF
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm">
                  <Play className="w-4 h-4 mr-2" />
                  Test Run
                  <ChevronDown className="w-4 h-4 ml-2" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => void handleTestRun()}>Run Now</DropdownMenuItem>
                <DropdownMenuItem onClick={() => void handleTestRun({ simulateFailFirstNode: true })}>
                  Run with Test Data
                </DropdownMenuItem>
                <DropdownMenuItem>Schedule Run</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon">
                  <ChevronDown className="w-4 h-4 rotate-[270deg]" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  onClick={() => {
                    setImportExportMode("export")
                    setImportExportOpen(true)
                  }}
                >
                  <FileDown className="w-4 h-4 mr-2" />
                  Export JSON
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    setImportExportMode("import")
                    setImportExportOpen(true)
                  }}
                >
                  <FileUp className="w-4 h-4 mr-2" />
                  Import JSON
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => workflowId && router.push(`/builder?clone=${workflowId}`)} disabled={!workflowId}>
                  <Copy className="w-4 h-4 mr-2" />
                  Clone
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        </div>

        <div className="flex-1 min-h-0 border-t border-border flex overflow-hidden">
          {!workflowId && !workflow?.id ? (
            <div className="flex-1 flex items-center justify-center p-6">
              <div className="w-full max-w-xl rounded-xl border border-border bg-card p-6 md:p-8">
                <h2 className="text-lg font-semibold">Create Workflow First</h2>
                <p className="text-sm text-muted-foreground mt-1">
                  Start by creating a workflow. After that, you can add nodes, create custom nodes, connect them, edit
                  properties, and save your workflow.
                </p>
                <div className="mt-5 space-y-3">
                  <Input
                    value={workflow?.name ?? ""}
                    onChange={(e) => {
                      setWorkflow(workflow ? { ...workflow, name: e.target.value } : null)
                      useBuilderStore.setState({ hasUnsavedChanges: true })
                    }}
                    placeholder="Enter workflow name"
                  />
                  <Button onClick={handleCreateWorkflow} disabled={createWorkflow.isPending}>
                    {createWorkflow.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                    Create Workflow
                  </Button>
                </div>
              </div>
            </div>
          ) : chooseDiagram ? (
            <div className="flex-1 flex items-center justify-center p-6">
              <div className="w-full max-w-3xl rounded-xl border border-border bg-card p-6 md:p-8">
                <h2 className="text-lg font-semibold">Choose Diagram Type</h2>
                <p className="text-sm text-muted-foreground mt-1">
                  Pick the kind of diagram you want to build. AI generation will automatically use this choice.
                </p>
                <div className="mt-6 grid gap-4 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => void handleChooseDiagramType("architecture_system")}
                    className="rounded-xl border border-border bg-background p-5 text-left transition hover:border-foreground/30 hover:bg-muted/30"
                  >
                    <div className="font-medium">Architecture diagram</div>
                    <div className="mt-2 text-sm text-muted-foreground">
                      System components, services, data stores, queues, and workflow flows.
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleChooseDiagramType("domain_class_diagram")}
                    className="rounded-xl border border-border bg-background p-5 text-left transition hover:border-foreground/30 hover:bg-muted/30"
                  >
                    <div className="font-medium">Domain class diagram</div>
                    <div className="mt-2 text-sm text-muted-foreground">
                      Core entities and enums only. AI strips repositories, services, and persistence from output.
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleChooseDiagramType("class_uml")}
                    className="rounded-xl border border-border bg-background p-5 text-left transition hover:border-foreground/30 hover:bg-muted/30"
                  >
                    <div className="font-medium">Class diagram (full UML)</div>
                    <div className="mt-2 text-sm text-muted-foreground">
                      Classes, interfaces, services, repositories, tables, associations, composition, and multiplicities.
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleChooseDiagramType("database_schema")}
                    className="rounded-xl border border-border bg-background p-5 text-left transition hover:border-foreground/30 hover:bg-muted/30"
                  >
                    <div className="font-medium">Database schema</div>
                    <div className="mt-2 text-sm text-muted-foreground">
                      Physical tables, keys, and relationships. AI normalizes toward «table» modeling.
                    </div>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <CustomNodesProvider>
              <WorkflowCanvas onFocusNode={handleFocusNode} />
            </CustomNodesProvider>
          )}
        </div>

      <ValidationDrawer
        open={validationDrawerOpen}
        onOpenChange={setValidationDrawerOpen}
        valid={validation?.valid ?? true}
        errors={validation?.errors ?? []}
        warnings={validation?.warnings ?? []}
        onFocusNode={handleFocusNode}
      />

      <ImportExportDialog open={importExportOpen} onOpenChange={setImportExportOpen} mode={importExportMode} />

      <BuilderAiDialog
        open={builderAiOpen}
        onOpenChange={setBuilderAiOpen}
        diagramType={normalizeDiagramType(workflow?.diagramType)}
      />
    </div>
  )
}

