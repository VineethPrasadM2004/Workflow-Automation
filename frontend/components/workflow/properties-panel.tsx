"use client"

import { Node } from "@xyflow/react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Button } from "@/components/ui/button"
import { Trash2, X } from "lucide-react"

interface PropertiesPanelProps {
  selectedNode: Node | null
  onClose: () => void
  onUpdateNode: (id: string, data: Record<string, unknown>) => void
  onDeleteNode: (id: string) => void
}

export function PropertiesPanel({ 
  selectedNode, 
  onClose, 
  onUpdateNode,
  onDeleteNode 
}: PropertiesPanelProps) {
  if (!selectedNode) {
    return (
      <div className="w-72 border-l border-border bg-card p-4">
        <p className="text-sm text-muted-foreground text-center py-8">
          Select a node to view its properties
        </p>
      </div>
    )
  }

  const nodeType = selectedNode.type
  const nodeData = selectedNode.data as Record<string, unknown>

  return (
    <div className="w-72 border-l border-border bg-card flex flex-col">
      <div className="flex items-center justify-between p-4 border-b border-border">
        <div>
          <h3 className="text-sm font-semibold">Node Properties</h3>
          <p className="text-xs text-muted-foreground capitalize">{nodeType} Node</p>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose}>
          <X className="w-4 h-4" />
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        <div className="space-y-2">
          <Label htmlFor="node-label">Label</Label>
          <Input
            id="node-label"
            value={(nodeData.label as string) || ""}
            onChange={(e) => onUpdateNode(selectedNode.id, { ...nodeData, label: e.target.value })}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="node-description">Description</Label>
          <Textarea
            id="node-description"
            value={(nodeData.description as string) || ""}
            onChange={(e) => onUpdateNode(selectedNode.id, { ...nodeData, description: e.target.value })}
            placeholder="Add a description..."
            rows={3}
          />
        </div>

        {nodeType === "trigger" && (
          <>
            <div className="space-y-2">
              <Label>Trigger Type</Label>
              <Select defaultValue="webhook">
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="webhook">Webhook</SelectItem>
                  <SelectItem value="manual">Manual</SelectItem>
                  <SelectItem value="schedule">Scheduled</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center justify-between">
              <Label>Active</Label>
              <Switch defaultChecked />
            </div>
          </>
        )}

        {nodeType === "condition" && (
          <>
            <div className="space-y-2">
              <Label>Operator</Label>
              <Select defaultValue="gt">
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="gt">Greater Than</SelectItem>
                  <SelectItem value="lt">Less Than</SelectItem>
                  <SelectItem value="eq">Equals</SelectItem>
                  <SelectItem value="gte">Greater Than or Equal</SelectItem>
                  <SelectItem value="lte">Less Than or Equal</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="threshold">Threshold Value</Label>
              <Input id="threshold" type="number" placeholder="100" />
            </div>
          </>
        )}

        {nodeType === "action" && (
          <>
            <div className="space-y-2">
              <Label>Action Type</Label>
              <Select defaultValue="alert">
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="alert">Send Alert</SelectItem>
                  <SelectItem value="recommendation">Generate Recommendation</SelectItem>
                  <SelectItem value="log">Create Log Entry</SelectItem>
                  <SelectItem value="ai">Trigger AI Analysis</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="target">Target/Channel</Label>
              <Input id="target" placeholder="e.g., #alerts, email@example.com" />
            </div>
            <div className="flex items-center justify-between">
              <Label>Retry on Failure</Label>
              <Switch defaultChecked />
            </div>
          </>
        )}
      </div>

      <div className="p-4 border-t border-border">
        <Button
          variant="destructive"
          size="sm"
          className="w-full"
          onClick={() => onDeleteNode(selectedNode.id)}
        >
          <Trash2 className="w-4 h-4 mr-2" />
          Delete Node
        </Button>
      </div>
    </div>
  )
}
