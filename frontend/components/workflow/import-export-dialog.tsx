"use client"

import { useState } from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { useImportWorkflow } from "@/hooks/use-workflow-api"
import { useBuilderStore } from "@/stores/builder-store"
import { Loader2 } from "lucide-react"

interface ImportExportDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: "import" | "export"
  onExported?: () => void
}

export function ImportExportDialog({ open, onOpenChange, mode, onExported }: ImportExportDialogProps) {
  const [json, setJson] = useState("")
  const [name, setName] = useState("")
  const [key, setKey] = useState("")
  const importWorkflow = useImportWorkflow()
  const { workflow, nodes, edges } = useBuilderStore()

  const handleExport = () => {
    const data = {
      name: workflow?.name ?? "Untitled",
      key: workflow?.key ?? `workflow-${Date.now()}`,
      description: workflow?.description,
      category: workflow?.category,
      tags: workflow?.tags ?? [],
      nodes,
      edges,
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `${(workflow?.key ?? "workflow").replace(/\s/g, "-")}.json`
    a.click()
    URL.revokeObjectURL(url)
    onExported?.()
    onOpenChange(false)
  }

  const handleImport = async () => {
    let data: {
      name?: string
      key?: string
      nodes?: unknown[]
      edges?: unknown[]
      description?: unknown
      category?: unknown
      tags?: unknown
    }
    try {
      data = JSON.parse(json)
    } catch {
      return
    }
    if (!data?.nodes || !Array.isArray(data.nodes)) return
    const wname = name.trim() || (typeof data.name === "string" ? data.name : "Imported Workflow")
    const wkey = key.trim() || (typeof data.key === "string" ? data.key : `imported-${Date.now()}`)
    try {
      const w = await importWorkflow.mutateAsync({
        name: wname,
        key: wkey.replace(/\s/g, "-").toLowerCase(),
        nodes: data.nodes,
        edges: Array.isArray(data.edges) ? data.edges : [],
        description: typeof data.description === "string" ? data.description : undefined,
        category: typeof data.category === "string" ? data.category : undefined,
        tags: Array.isArray(data.tags) ? data.tags : [],
      })
      if (w?.id) {
        window.location.href = `/builder?id=${w.id}`
      }
      onOpenChange(false)
      setJson("")
      setName("")
      setKey("")
    } catch {}
  }

  if (mode === "export") {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Export Workflow</DialogTitle>
            <DialogDescription>Download workflow as JSON file.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={handleExport}>Download JSON</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Import Workflow</DialogTitle>
          <DialogDescription>Paste JSON or upload a workflow file.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <label className="text-sm font-medium">JSON</label>
            <textarea
              className="w-full min-h-32 p-3 rounded-md border border-input bg-background text-sm font-mono"
              value={json}
              onChange={(e) => setJson(e.target.value)}
              placeholder='{"name":"...","key":"...","nodes":[],"edges":[]}'
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Name</label>
              <input
                className="w-full p-2 rounded-md border border-input bg-background text-sm"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Workflow name"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Key</label>
              <input
                className="w-full p-2 rounded-md border border-input bg-background text-sm"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                placeholder="workflow-key"
              />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleImport} disabled={!json.trim() || importWorkflow.isPending}>
            {importWorkflow.isPending && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
            Import
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
