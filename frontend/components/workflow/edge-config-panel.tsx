"use client"

import type { Edge } from "@xyflow/react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Trash2, X } from "lucide-react"
import { cn } from "@/lib/utils"

type UmlRelationType =
  | "association"
  | "aggregation"
  | "composition"
  | "generalization"
  | "dependency"
  | "realization"

type UmlNavigability = "none" | "sourceToTarget" | "targetToSource"

function getUml(edge: Edge): any {
  const d = (edge as any)?.data
  const uml = d && typeof d === "object" ? (d as any).uml : null
  return uml && typeof uml === "object" ? uml : null
}

export function EdgeConfigPanel(props: {
  selectedEdge: Edge | null
  onClose: () => void
  onUpdateEdge: (id: string, patch: Partial<Edge>) => void
  onDeleteEdge: (id: string) => void
  className?: string
}) {
  const { selectedEdge, onClose, onUpdateEdge, onDeleteEdge, className } = props

  if (!selectedEdge) {
    return (
      <div
        className={cn(
          "box-border flex h-full min-h-0 w-full min-w-0 max-w-full flex-col items-center justify-center overflow-hidden border-l border-border bg-card p-6 sm:p-8",
          className
        )}
      >
        <div className="text-center space-y-2">
          <p className="text-sm font-medium text-muted-foreground">Edge Properties</p>
          <p className="text-xs text-muted-foreground">Select an edge on the canvas to edit relationship metadata.</p>
        </div>
      </div>
    )
  }

  const uml = getUml(selectedEdge) ?? {}
  const relationType = (uml?.relationType as UmlRelationType | undefined) ?? "association"
  const navigable = (uml?.navigable as UmlNavigability | undefined) ?? "none"
  const sourceMultiplicity = typeof uml?.sourceMultiplicity === "string" ? uml.sourceMultiplicity : ""
  const targetMultiplicity = typeof uml?.targetMultiplicity === "string" ? uml.targetMultiplicity : ""
  const label = typeof (selectedEdge as any)?.label === "string" ? String((selectedEdge as any).label) : ""

  const patchUml = (next: Record<string, unknown>) => {
    onUpdateEdge(selectedEdge.id, {
      data: {
        ...(typeof selectedEdge.data === "object" && selectedEdge.data ? (selectedEdge.data as any) : {}),
        uml: { ...(uml ?? {}), ...next },
      },
    } as any)
  }

  return (
    <div
      className={cn(
        "box-border flex h-full min-h-0 w-full min-w-0 max-w-full flex-col overflow-hidden border-l border-border bg-card",
        className
      )}
    >
      <div className="flex shrink-0 items-start justify-between gap-2 border-b border-border p-4">
        <div className="min-w-0 flex-1 pr-2">
          <h3 className="truncate text-sm font-semibold">Edge Properties</h3>
          <p className="truncate text-xs text-muted-foreground">Relationship / connector</p>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose}>
          <X className="w-4 h-4" />
        </Button>
      </div>

      <form className="min-h-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto p-4" onSubmit={(e) => e.preventDefault()}>
        <div className="min-w-0 space-y-2">
          <Label htmlFor="uml-rel-type">Relation type</Label>
          <Select value={relationType} onValueChange={(v) => patchUml({ relationType: v })}>
            <SelectTrigger id="uml-rel-type" className="w-full min-w-0 max-w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="association">Association</SelectItem>
              <SelectItem value="aggregation">Aggregation</SelectItem>
              <SelectItem value="composition">Composition</SelectItem>
              <SelectItem value="generalization">Generalization</SelectItem>
              <SelectItem value="dependency">Dependency</SelectItem>
              <SelectItem value="realization">Realization</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="min-w-0 space-y-2">
          <Label htmlFor="uml-edge-label">Label / role</Label>
          <Input
            id="uml-edge-label"
            className="min-w-0 w-full max-w-full"
            value={label}
            onChange={(e) => onUpdateEdge(selectedEdge.id, { label: e.target.value } as any)}
            placeholder="e.g. line items"
          />
        </div>

        <div className="grid min-w-0 grid-cols-2 gap-3">
          <div className="min-w-0 space-y-2">
            <Label htmlFor="uml-src-mult">Source mult.</Label>
            <Input
              id="uml-src-mult"
              className="min-w-0"
              value={sourceMultiplicity}
              onChange={(e) => patchUml({ sourceMultiplicity: e.target.value })}
              placeholder="1"
            />
          </div>
          <div className="min-w-0 space-y-2">
            <Label htmlFor="uml-tgt-mult">Target mult.</Label>
            <Input
              id="uml-tgt-mult"
              className="min-w-0"
              value={targetMultiplicity}
              onChange={(e) => patchUml({ targetMultiplicity: e.target.value })}
              placeholder="0..*"
            />
          </div>
        </div>

        <div className="min-w-0 space-y-2">
          <Label htmlFor="uml-nav">Navigability</Label>
          <Select value={navigable} onValueChange={(v) => patchUml({ navigable: v })}>
            <SelectTrigger id="uml-nav" className="w-full min-w-0 max-w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">None</SelectItem>
              <SelectItem value="sourceToTarget">Source → Target</SelectItem>
              <SelectItem value="targetToSource">Target → Source</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </form>

      <div className="p-4 border-t border-border shrink-0 bg-card">
        <Button variant="destructive" size="sm" className="w-full" onClick={() => onDeleteEdge(selectedEdge.id)}>
          <Trash2 className="w-4 h-4 mr-2" />
          Delete Edge
        </Button>
      </div>
    </div>
  )
}

