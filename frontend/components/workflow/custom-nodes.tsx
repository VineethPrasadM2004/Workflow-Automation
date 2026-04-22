"use client"

import { memo } from "react"
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react"
import { cn } from "@/lib/utils"
import { getNodeById } from "@/lib/node-registry"
import { useCustomNodes } from "@/lib/custom-nodes-context"
import { Box } from "lucide-react"

type NodeStatus = "idle" | "pending" | "running" | "success" | "failed"

interface BaseNodeData extends Record<string, unknown> {
  nodeKind?: string
  label: string
  description?: string
  status?: NodeStatus
  config?: Record<string, unknown>
}

type WorkflowCanvasNode = Node<BaseNodeData, string>

const statusColors: Record<NodeStatus, string> = {
  idle: "border-border",
  pending: "border-amber-500 shadow-amber-500/20",
  running: "border-blue-500 shadow-blue-500/20 animate-pulse",
  success: "border-emerald-500 shadow-emerald-500/20",
  failed: "border-red-500 shadow-red-500/20",
}

export const TriggerNode = memo(({ data, selected }: NodeProps<WorkflowCanvasNode>) => {
  const customNodes = useCustomNodes()
  const status = data.status || "idle"
  const def = data.nodeKind ? getNodeById(data.nodeKind, customNodes) : null
  const Icon = typeof def?.icon === "function" ? def.icon : Box

  return (
    <div
      className={cn(
        "px-4 py-3 rounded-lg border-2 bg-card min-w-[180px] shadow-lg transition-all",
        statusColors[status],
        selected && "ring-2 ring-primary ring-offset-2 ring-offset-background"
      )}
    >
      <Handle
        type="target"
        id="in-left"
        position={Position.Left}
        className="!w-4 !h-4 !bg-emerald-500 !border-2 !border-background"
      />
      <Handle
        type="target"
        id="in-top"
        position={Position.Top}
        className="!w-4 !h-4 !bg-emerald-500 !border-2 !border-background"
      />
      <div className="flex items-center gap-2 mb-1">
        <div className="w-7 h-7 rounded-md bg-emerald-500/15 flex items-center justify-center">
          {Icon && <Icon className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
        </div>
        <div>
          <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
            Trigger
          </span>
        </div>
      </div>
      <p className="text-sm font-medium">{data.label}</p>
      {data.description && (
        <p className="text-xs text-muted-foreground mt-1">{data.description}</p>
      )}
      <Handle
        type="source"
        id="out-right"
        position={Position.Right}
        className="!w-4 !h-4 !bg-emerald-500 !border-2 !border-background"
      />
      <Handle
        type="source"
        id="out-bottom"
        position={Position.Bottom}
        className="!w-4 !h-4 !bg-emerald-500 !border-2 !border-background"
      />
    </div>
  )
})
TriggerNode.displayName = "TriggerNode"

export const ConditionNode = memo(({ data, selected }: NodeProps<WorkflowCanvasNode>) => {
  const customNodes = useCustomNodes()
  const status = data.status || "idle"
  const def = data.nodeKind ? getNodeById(data.nodeKind, customNodes) : null
  const Icon = typeof def?.icon === "function" ? def.icon : Box

  return (
    <div
      className={cn(
        "px-4 py-3 rounded-lg border-2 bg-card min-w-[180px] shadow-lg transition-all",
        statusColors[status],
        selected && "ring-2 ring-primary ring-offset-2 ring-offset-background"
      )}
    >
      <Handle
        type="target"
        id="in-left"
        position={Position.Left}
        className="!w-4 !h-4 !bg-amber-500 !border-2 !border-background"
      />
      <Handle
        type="target"
        id="in-top"
        position={Position.Top}
        className="!w-4 !h-4 !bg-amber-500 !border-2 !border-background"
      />
      <div className="flex items-center gap-2 mb-1">
        <div className="w-7 h-7 rounded-md bg-amber-500/15 flex items-center justify-center">
          {Icon && <Icon className="w-4 h-4 text-amber-600 dark:text-amber-400" />}
        </div>
        <div>
          <span className="text-[10px] font-medium text-amber-600 dark:text-amber-400 uppercase tracking-wider">
            Condition
          </span>
        </div>
      </div>
      <p className="text-sm font-medium">{data.label}</p>
      {data.description && (
        <p className="text-xs text-muted-foreground mt-1">{data.description}</p>
      )}
      <Handle
        type="source"
        position={Position.Right}
        id="out-right"
        className="!w-4 !h-4 !bg-amber-500 !border-2 !border-background"
      />
      <Handle
        type="source"
        id="out-bottom"
        position={Position.Bottom}
        className="!w-4 !h-4 !bg-amber-500 !border-2 !border-background"
      />
    </div>
  )
})
ConditionNode.displayName = "ConditionNode"

export const ActionNode = memo(({ data, selected }: NodeProps<WorkflowCanvasNode>) => {
  const customNodes = useCustomNodes()
  const status = data.status || "idle"
  const def = data.nodeKind ? getNodeById(data.nodeKind, customNodes) : null
  const Icon = typeof def?.icon === "function" ? def.icon : Box

  return (
    <div
      className={cn(
        "px-4 py-3 rounded-lg border-2 bg-card min-w-[180px] shadow-lg transition-all",
        statusColors[status],
        selected && "ring-2 ring-primary ring-offset-2 ring-offset-background"
      )}
    >
      <Handle
        type="target"
        id="in-left"
        position={Position.Left}
        className="!w-4 !h-4 !bg-blue-500 !border-2 !border-background"
      />
      <Handle
        type="target"
        id="in-top"
        position={Position.Top}
        className="!w-4 !h-4 !bg-blue-500 !border-2 !border-background"
      />
      <div className="flex items-center gap-2 mb-1">
        <div className="w-7 h-7 rounded-md bg-blue-500/15 flex items-center justify-center">
          {Icon && <Icon className="w-4 h-4 text-blue-600 dark:text-blue-400" />}
        </div>
        <div>
          <span className="text-[10px] font-medium text-blue-600 dark:text-blue-400 uppercase tracking-wider">
            Action
          </span>
        </div>
      </div>
      <p className="text-sm font-medium">{data.label}</p>
      {data.description && (
        <p className="text-xs text-muted-foreground mt-1">{data.description}</p>
      )}
      <Handle
        type="source"
        id="out-right"
        position={Position.Right}
        className="!w-4 !h-4 !bg-blue-500 !border-2 !border-background"
      />
      <Handle
        type="source"
        id="out-bottom"
        position={Position.Bottom}
        className="!w-4 !h-4 !bg-blue-500 !border-2 !border-background"
      />
    </div>
  )
})
ActionNode.displayName = "ActionNode"

export const nodeTypes = {
  trigger: TriggerNode,
  condition: ConditionNode,
  action: ActionNode,
}
