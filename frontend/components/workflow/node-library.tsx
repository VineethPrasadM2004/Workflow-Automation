"use client"

import { useState, useMemo } from "react"
import { Search, Plus, Box, GripVertical, Link2, Cloud, Database, Server, Shield, Activity, GitBranch, Shapes } from "lucide-react"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import {
  getNodesByKind,
  searchNodes,
  createNodeFromDefinition,
  type NodeDefinition,
} from "../../lib/node-registry"
import { useCustomNodesStore } from "@/stores/custom-nodes-store"
import { CreateCustomNodeDialog } from "./create-custom-node-dialog"
import type { Node } from "@xyflow/react"
import { isUmlLikeDiagramType, type DiagramType } from "@/stores/builder-store"

interface NodeLibraryProps {
  onAddNode: (node: Node) => void
  arrowLinkActive: boolean
  onArrowLinkActiveChange: (active: boolean) => void
  diagramType?: DiagramType
  /** Merged onto root; use e.g. `border-0` when the parent column already draws the edge border. */
  className?: string
}

export function NodeLibrary({
  onAddNode,
  arrowLinkActive,
  onArrowLinkActiveChange,
  diagramType = "architecture_system",
  className,
}: NodeLibraryProps) {
  const isUmlLike = isUmlLikeDiagramType(diagramType)
  const [search, setSearch] = useState("")
  const [createCustomOpen, setCreateCustomOpen] = useState(false)
  const customNodes = useCustomNodesStore((s) => s.customNodes)
  const results = useMemo(() => searchNodes(search, customNodes), [search, customNodes])

  const cloudAws = useMemo(() => getNodesByKind("cloud:aws", customNodes), [customNodes])
  const cloudGcp = useMemo(() => getNodesByKind("cloud:gcp", customNodes), [customNodes])
  const cloudAzure = useMemo(() => getNodesByKind("cloud:azure", customNodes), [customNodes])
  const dataDb = useMemo(() => getNodesByKind("data:db", customNodes), [customNodes])
  const dataCache = useMemo(() => getNodesByKind("data:cache", customNodes), [customNodes])
  const dataQueue = useMemo(() => getNodesByKind("data:queue", customNodes), [customNodes])
  const appFrontend = useMemo(() => getNodesByKind("app:frontend", customNodes), [customNodes])
  const appBackend = useMemo(() => getNodesByKind("app:backend", customNodes), [customNodes])
  const security = useMemo(() => getNodesByKind("security", customNodes), [customNodes])
  const observability = useMemo(() => getNodesByKind("observability", customNodes), [customNodes])
  const devops = useMemo(() => getNodesByKind("devops", customNodes), [customNodes])
  const uml = useMemo(() => getNodesByKind("uml", customNodes), [customNodes])

  const displayNodes = search ? results : null

  const handleDragStart = (e: React.DragEvent, def: NodeDefinition) => {
    e.stopPropagation()
    e.dataTransfer.setData("application/reactflow", JSON.stringify({ nodeKind: def.id }))
    e.dataTransfer.effectAllowed = "move"
  }

  const handleAddClick = (def: NodeDefinition) => {
    const node = createNodeFromDefinition(def, { x: 250 + Math.random() * 100, y: 150 + Math.random() * 100 })
    onAddNode(node)
  }

  const renderNodeCard = (def: NodeDefinition) => {
    const Icon = typeof def.icon === "function" ? def.icon : Box
    const kind = def.kind ?? "custom"
    const isCloud = kind.startsWith("cloud:")
    const isData = kind.startsWith("data:")
    const isApp = kind.startsWith("app:")
    const isSec = kind === "security"
    const isObs = kind === "observability"
    const isDevops = kind === "devops"
    const s = isCloud
      ? { card: "hover:border-emerald-500/50 hover:bg-emerald-500/5", icon: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" }
      : isData
        ? { card: "hover:border-amber-500/50 hover:bg-amber-500/5", icon: "bg-amber-500/15 text-amber-600 dark:text-amber-400" }
        : isApp
          ? { card: "hover:border-blue-500/50 hover:bg-blue-500/5", icon: "bg-blue-500/15 text-blue-600 dark:text-blue-400" }
          : isSec
            ? { card: "hover:border-rose-500/50 hover:bg-rose-500/5", icon: "bg-rose-500/15 text-rose-600 dark:text-rose-400" }
            : isObs
              ? { card: "hover:border-violet-500/50 hover:bg-violet-500/5", icon: "bg-violet-500/15 text-violet-600 dark:text-violet-400" }
              : isDevops
                ? { card: "hover:border-cyan-500/50 hover:bg-cyan-500/5", icon: "bg-cyan-500/15 text-cyan-600 dark:text-cyan-400" }
                : { card: "hover:border-neutral-500/40 hover:bg-neutral-500/5", icon: "bg-neutral-500/10 text-muted-foreground" }
    return (
      <div
        key={def.id}
        className={cn(
          "flex min-w-0 items-center gap-2 rounded-lg border border-border bg-background p-3 transition-colors cursor-pointer",
          s.card
        )}
      >
        <button
          type="button"
          draggable
          title="Drag onto canvas"
          onDragStart={(e) => handleDragStart(e, def)}
          className={cn(
            "shrink-0 p-1 rounded-md border border-border bg-muted/50 text-muted-foreground cursor-grab active:cursor-grabbing",
            "hover:bg-muted hover:text-foreground"
          )}
          aria-label={`Drag ${def.label} onto canvas`}
        >
          <GripVertical className="w-4 h-4 pointer-events-none" />
        </button>
        <div
          role="button"
          tabIndex={0}
          className="flex flex-1 min-w-0 items-center gap-3 outline-none"
          onClick={() => handleAddClick(def)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault()
              handleAddClick(def)
            }
          }}
        >
          <div className={cn("w-8 h-8 rounded-md flex items-center justify-center shrink-0", s.icon)}>
            <Icon className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <span className="text-sm font-medium block">{def.label}</span>
            {def.description && (
              <span className="text-xs text-muted-foreground line-clamp-2">{def.description}</span>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div
      className={cn(
        "flex h-full min-h-0 w-full flex-col overflow-hidden bg-card border-r border-border",
        className
      )}
    >
      <div className="shrink-0 border-b border-border p-4 space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search nodes..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Button
          type="button"
          variant={arrowLinkActive ? "default" : "outline"}
          size="sm"
          className="h-auto w-full justify-start gap-2 whitespace-normal py-2 text-left"
          aria-pressed={arrowLinkActive}
          onClick={() => onArrowLinkActiveChange(!arrowLinkActive)}
        >
          <Link2 className="w-4 h-4" />
          {arrowLinkActive
            ? isUmlLike
              ? "Drawing relations — pick source, then target"
              : "Drawing arrows — pick source, then target"
            : isUmlLike
              ? "Draw relationships between classes"
              : "Draw arrows between nodes"}
        </Button>
        {arrowLinkActive && (
          <p className="text-[11px] text-muted-foreground leading-snug">
            Click a node to set the source, then click another node for the target. Press Esc to cancel.
          </p>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-4 space-y-6">
        {displayNodes ? (
          <div className="space-y-4">
            <div>
              <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
                Results ({displayNodes.length})
              </h3>
              <div className="space-y-2">
                {displayNodes.map((def) => renderNodeCard(def))}
              </div>
            </div>
            <div className="pt-2 border-t border-border">
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => setCreateCustomOpen(true)}
              >
                <Plus className="w-4 h-4 mr-2" />
                Create Custom Node
              </Button>
            </div>
          </div>
        ) : (
          <>
            {isUmlLike ? (
              <div>
                <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3 flex items-center gap-2">
                  <Shapes className="w-3.5 h-3.5" />
                  UML
                </h3>
                <div className="space-y-2">
                  {uml.map((def) => renderNodeCard(def))}
                </div>
                <div className="pt-4 border-t border-border mt-4">
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={() => setCreateCustomOpen(true)}
                  >
                    <Plus className="w-4 h-4 mr-2" />
                    Create Custom Node
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div>
                  <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3 flex items-center gap-2">
                    <Cloud className="w-3.5 h-3.5" />
                    Cloud
                  </h3>
                  <div className="space-y-2">
                    {cloudAws.map((def) => renderNodeCard(def))}
                    {cloudGcp.map((def) => renderNodeCard(def))}
                    {cloudAzure.map((def) => renderNodeCard(def))}
                  </div>
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3 flex items-center gap-2">
                    <Database className="w-3.5 h-3.5" />
                    Data
                  </h3>
                  <div className="space-y-2">
                    {dataDb.map((def) => renderNodeCard(def))}
                    {dataCache.map((def) => renderNodeCard(def))}
                    {dataQueue.map((def) => renderNodeCard(def))}
                  </div>
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3 flex items-center gap-2">
                    <Server className="w-3.5 h-3.5" />
                    App
                  </h3>
                  <div className="space-y-2">
                    {appFrontend.map((def) => renderNodeCard(def))}
                    {appBackend.map((def) => renderNodeCard(def))}
                  </div>
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3 flex items-center gap-2">
                    <Shield className="w-3.5 h-3.5" />
                    Security
                  </h3>
                  <div className="space-y-2">
                    {security.map((def) => renderNodeCard(def))}
                  </div>
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3 flex items-center gap-2">
                    <Activity className="w-3.5 h-3.5" />
                    Observability
                  </h3>
                  <div className="space-y-2">
                    {observability.map((def) => renderNodeCard(def))}
                  </div>
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3 flex items-center gap-2">
                    <GitBranch className="w-3.5 h-3.5" />
                    DevOps
                  </h3>
                  <div className="space-y-2">
                    {devops.map((def) => renderNodeCard(def))}
                  </div>
                </div>
                <div className="pt-4 border-t border-border">
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={() => setCreateCustomOpen(true)}
                  >
                    <Plus className="w-4 h-4 mr-2" />
                    Create Custom Node
                  </Button>
                </div>
              </>
            )}
          </>
        )}
      </div>
      <CreateCustomNodeDialog open={createCustomOpen} onOpenChange={setCreateCustomOpen} />
    </div>
  )
}
