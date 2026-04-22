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
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useTemplates, useCreateFromTemplate } from "@/hooks/use-workflow-api"
import { Loader2, Zap, GitBranch, ArrowRight, ChevronLeft } from "lucide-react"
import { toast } from "sonner"
import { getNodeById } from "@/lib/node-registry"

interface TemplateDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated?: (workflowId: string) => void
}

type Step = "choose" | "review"

export function TemplateDialog({ open, onOpenChange, onCreated }: TemplateDialogProps) {
  const [step, setStep] = useState<Step>("choose")
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [name, setName] = useState("")
  const { data: templates, isLoading, isError } = useTemplates(open)
  const createFrom = useCreateFromTemplate()

  const list = (templates ?? []) as {
    id: string
    name: string
    description?: string
    category?: string
    tags?: string[]
    nodes?: { id: string; type?: string; data?: { nodeKind?: string; label?: string } }[]
    edges?: unknown[]
  }[]

  const selectedTemplate = list.find((t) => t.id === selectedId)

  const triggers =
    selectedTemplate && Array.isArray(selectedTemplate.nodes)
      ? selectedTemplate.nodes.filter((n) => n.type === "trigger")
      : []
  const conditions =
    selectedTemplate && Array.isArray(selectedTemplate.nodes)
      ? selectedTemplate.nodes.filter((n) => n.type === "condition")
      : []
  const actions =
    selectedTemplate && Array.isArray(selectedTemplate.nodes)
      ? selectedTemplate.nodes.filter((n) => n.type === "action")
      : []

  const getLabel = (n: { data?: { nodeKind?: string; label?: string }; type?: string }) => {
    if (n.data?.label) return n.data.label
    const def = n.data?.nodeKind ? getNodeById(n.data.nodeKind) : null
    return def?.label ?? n.type ?? "Node"
  }

  const handleNext = () => {
    if (selectedId) setStep("review")
  }

  const handleBack = () => {
    setStep("choose")
    setSelectedId(null)
    setName("")
  }

  const handleCreate = async () => {
    if (!selectedId || !name.trim()) return
    try {
      const w = await createFrom.mutateAsync({ templateId: selectedId, name: name.trim() })
      if (w?.id) {
        onCreated?.(w.id)
        onOpenChange(false)
        setStep("choose")
        setSelectedId(null)
        setName("")
      }
    } catch (e) {
      toast.error((e as Error).message ?? "Failed to create workflow from template")
    }
  }

  const handleOpenChange = (o: boolean) => {
    if (!o) {
      setStep("choose")
      setSelectedId(null)
      setName("")
    }
    onOpenChange(o)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Create from Template</DialogTitle>
          <DialogDescription>
            {step === "choose"
              ? "Choose a template to start your workflow. Each template includes pre-configured triggers, conditions, and actions."
              : "Review the workflow structure and name your workflow."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          {isLoading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
            </div>
          ) : isError ? (
            <p className="text-sm text-destructive">Unable to load templates. Ensure the backend is running and run: <code className="text-xs bg-muted px-1 rounded">npx prisma db seed</code></p>
          ) : list.length === 0 ? (
            <div className="text-center py-6 space-y-2">
              <p className="text-sm text-muted-foreground">No templates available.</p>
              <p className="text-xs text-muted-foreground">
                Run <code className="bg-muted px-1 rounded">npx prisma db seed</code> in the backend folder to seed starter templates.
              </p>
            </div>
          ) : step === "choose" ? (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-2">
              {list.map((t) => {
                const nodeCount = Array.isArray(t.nodes) ? t.nodes.length : 0
                return (
                  <div
                    key={t.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedId(t.id)}
                    onKeyDown={(e) => e.key === "Enter" && setSelectedId(t.id)}
                    className={`p-4 rounded-lg border cursor-pointer transition-colors ${
                      selectedId === t.id ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "border-border hover:bg-muted/50"
                    }`}
                  >
                    <div className="font-medium">{t.name}</div>
                    {t.category && (
                      <span className="text-xs text-muted-foreground uppercase tracking-wide">{t.category}</span>
                    )}
                    {t.description && (
                      <div className="text-xs text-muted-foreground mt-2 line-clamp-2">{t.description}</div>
                    )}
                    {nodeCount > 0 && (
                      <div className="text-xs text-muted-foreground mt-1">{nodeCount} node{nodeCount !== 1 ? "s" : ""}</div>
                    )}
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="space-y-4">
              {selectedTemplate && (
                <div className="rounded-lg border border-border p-4 space-y-4 bg-muted/30">
                  <div>
                    <h4 className="font-medium">{selectedTemplate.name}</h4>
                    {selectedTemplate.description && (
                      <p className="text-xs text-muted-foreground mt-1">{selectedTemplate.description}</p>
                    )}
                  </div>
                  <div className="grid gap-3 text-sm">
                    {triggers.length > 0 && (
                      <div className="flex items-start gap-2">
                        <Zap className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                        <div>
                          <div className="font-medium text-muted-foreground text-xs uppercase mb-1">Triggers</div>
                          {triggers.map((n, i) => (
                            <div key={n.id ?? i} className="text-foreground">
                              {getLabel(n)}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {conditions.length > 0 && (
                      <div className="flex items-start gap-2">
                        <GitBranch className="w-4 h-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                        <div>
                          <div className="font-medium text-muted-foreground text-xs uppercase mb-1">Conditions</div>
                          {conditions.map((n, i) => (
                            <div key={n.id ?? i} className="text-foreground">
                              {getLabel(n)}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {actions.length > 0 && (
                      <div className="flex items-start gap-2">
                        <ArrowRight className="w-4 h-4 text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" />
                        <div>
                          <div className="font-medium text-muted-foreground text-xs uppercase mb-1">Actions</div>
                          {actions.map((n, i) => (
                            <div key={n.id ?? i} className="text-foreground">
                              {getLabel(n)}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="wf-name">Workflow name</Label>
                <Input
                  id="wf-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="My Workflow"
                />
              </div>
            </div>
          )}
        </div>
        <DialogFooter>
          {step === "review" ? (
            <>
              <Button variant="outline" onClick={handleBack}>
                <ChevronLeft className="w-4 h-4 mr-1" />
                Back
              </Button>
              <Button
                onClick={handleCreate}
                disabled={!name.trim() || createFrom.isPending}
              >
                {createFrom.isPending && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
                Create Workflow
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={() => handleOpenChange(false)}>
                Cancel
              </Button>
              <Button onClick={handleNext} disabled={!selectedId}>
                Next
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
