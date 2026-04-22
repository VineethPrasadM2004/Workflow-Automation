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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Box, Loader2, Plus, Trash2 } from "lucide-react"
import { useCustomNodesStore } from "@/stores/custom-nodes-store"
import type { NodeDefinition, NodeConfigField, NodeCategory } from "../../lib/node-registry"
import type { NodeShape } from "@/lib/workflow-graph/types"
import { toast } from "sonner"

interface CreateCustomNodeDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

const KIND_OPTIONS: { value: NodeCategory; label: string }[] = [
  { value: "custom", label: "Custom" },
  { value: "cloud:aws", label: "Cloud (AWS)" },
  { value: "cloud:gcp", label: "Cloud (GCP)" },
  { value: "cloud:azure", label: "Cloud (Azure)" },
  { value: "data:db", label: "Data (Database)" },
  { value: "data:cache", label: "Data (Cache)" },
  { value: "data:queue", label: "Data (Queue)" },
  { value: "app:frontend", label: "App (Frontend)" },
  { value: "app:backend", label: "App (Backend)" },
  { value: "security", label: "Security" },
  { value: "observability", label: "Observability" },
  { value: "devops", label: "DevOps" },
]

const FIELD_TYPES: { value: NodeConfigField["type"]; label: string }[] = [
  { value: "text", label: "Text" },
  { value: "number", label: "Number" },
  { value: "textarea", label: "Text area" },
  { value: "switch", label: "Switch" },
  { value: "select", label: "Select" },
]

const SHAPE_OPTIONS: { value: NodeShape; label: string }[] = [
  { value: "rectangle", label: "Rectangle" },
  { value: "square", label: "Square" },
  { value: "circle", label: "Circle" },
  { value: "diamond", label: "Diamond" },
  { value: "cylinder", label: "Cylinder" },
]

export function CreateCustomNodeDialog({ open, onOpenChange }: CreateCustomNodeDialogProps) {
  const [label, setLabel] = useState("")
  const [kind, setKind] = useState<NodeCategory>("custom")
  const [shape, setShape] = useState<NodeShape>("rectangle")
  const [description, setDescription] = useState("")
  const [configFields, setConfigFields] = useState<NodeConfigField[]>([])
  const { addCustomNode, customNodes } = useCustomNodesStore()

  const reset = () => {
    setLabel("")
    setKind("custom")
    setShape("rectangle")
    setDescription("")
    setConfigFields([])
  }

  const handleOpenChange = (o: boolean) => {
    if (!o) reset()
    onOpenChange(o)
  }

  const addConfigField = () => {
    setConfigFields((prev) => [
      ...prev,
      { key: `field_${Date.now()}`, label: "New Field", type: "text" },
    ])
  }

  const updateConfigField = (index: number, updates: Partial<NodeConfigField>) => {
    setConfigFields((prev) =>
      prev.map((f, i) => (i === index ? { ...f, ...updates } : f))
    )
  }

  const removeConfigField = (index: number) => {
    setConfigFields((prev) => prev.filter((_, i) => i !== index))
  }

  const handleCreate = () => {
    if (!label.trim()) {
      toast.error("Label is required")
      return
    }
    const id = `custom-${label.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "")}-${Date.now()}`
    if (customNodes.some((n) => n.id === id)) {
      toast.error("A custom node with similar name already exists")
      return
    }
    const defaultConfig: Record<string, unknown> = {}
    configFields.forEach((f) => {
      defaultConfig[f.key] = f.defaultValue ?? (f.type === "switch" ? false : f.type === "number" ? 0 : "")
    })
    const node: NodeDefinition = {
      id,
      kind,
      label: label.trim(),
      icon: Box,
      shape,
      description: description.trim() || undefined,
      defaultConfig,
      configFields,
    }
    addCustomNode(node)
    toast.success(`Custom node "${label}" created`)
    reset()
    handleOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Create Custom Node</DialogTitle>
          <DialogDescription>
            Define a custom node with your own label, type, and configuration fields.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label htmlFor="custom-label">Label</Label>
            <Input
              id="custom-label"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Send Slack Message"
            />
          </div>
          <div className="space-y-2">
            <Label>Category</Label>
            <Select value={kind} onValueChange={(v) => setKind(v as NodeCategory)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {KIND_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Diagram type</Label>
            <Select value={shape} onValueChange={(v) => setShape(v as NodeShape)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SHAPE_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="custom-desc">Description (optional)</Label>
            <Input
              id="custom-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What does this node do?"
            />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Config fields (optional)</Label>
              <Button type="button" variant="ghost" size="sm" onClick={addConfigField}>
                <Plus className="w-4 h-4 mr-1" />
                Add
              </Button>
            </div>
            {configFields.length === 0 ? (
              <p className="text-xs text-muted-foreground">No config fields. Add fields that users can configure.</p>
            ) : (
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {configFields.map((f, i) => (
                  <div key={i} className="flex gap-2 items-center p-2 rounded border border-border bg-muted/30">
                    <Input
                      placeholder="Key"
                      value={f.key}
                      onChange={(e) => updateConfigField(i, { key: e.target.value.replace(/\s/g, "_") })}
                      className="flex-1 min-w-0"
                    />
                    <Input
                      placeholder="Label"
                      value={f.label}
                      onChange={(e) => updateConfigField(i, { label: e.target.value })}
                      className="flex-1 min-w-0"
                    />
                    <Select
                      value={f.type}
                      onValueChange={(v) => updateConfigField(i, { type: v as NodeConfigField["type"] })}
                    >
                      <SelectTrigger className="w-28">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {FIELD_TYPES.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => removeConfigField(i)}
                      className="shrink-0"
                    >
                      <Trash2 className="w-4 h-4 text-destructive" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => handleOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleCreate} disabled={!label.trim()}>
            Create Node
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
