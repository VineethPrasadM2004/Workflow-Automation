"use client"

import { Node } from "@xyflow/react"
import {
  type NodeShape,
  DEFAULT_NODE_HEIGHT,
  DEFAULT_NODE_WIDTH,
  UML_CLASS_NODE_WIDTH,
  type UmlAttribute,
  type UmlMethod,
} from "@/lib/workflow-graph/types"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Button } from "@/components/ui/button"
import { Trash2, X, Copy } from "lucide-react"
import { cn } from "@/lib/utils"
import { getNodeById } from "../../lib/node-registry"
import type { NodeConfigField } from "../../lib/node-registry"
import { useCustomNodesStore } from "@/stores/custom-nodes-store"

function visibilitySymbol(v?: string) {
  if (v === "private") return "-"
  if (v === "protected") return "#"
  if (v === "package") return "~"
  return "+"
}

function parseVisibility(prefix: string | undefined): UmlAttribute["visibility"] {
  if (prefix === "-") return "private"
  if (prefix === "#") return "protected"
  if (prefix === "~") return "package"
  return "public"
}

function attributesToText(items: UmlAttribute[] | undefined) {
  return (items ?? [])
    .map((a) => `${visibilitySymbol(a.visibility)} ${a.name}${a.type ? `: ${a.type}` : ""}`)
    .join("\n")
}

function methodsToText(items: UmlMethod[] | undefined) {
  return (items ?? [])
    .map((m) => {
      const params = (m.params ?? []).map((p) => `${p.name}${p.type ? `: ${p.type}` : ""}`).join(", ")
      return `${visibilitySymbol(m.visibility)} ${m.name}(${params})${m.returnType ? `: ${m.returnType}` : ""}`
    })
    .join("\n")
}

function parseAttributes(text: string): UmlAttribute[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const m = /^([+\-#~])?\s*([^:]+?)(?:\s*:\s*(.+))?$/.exec(line)
      return {
        name: (m?.[2] ?? line).trim(),
        type: m?.[3]?.trim(),
        visibility: parseVisibility(m?.[1]),
      }
    })
}

function parseMethods(text: string): UmlMethod[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const m = /^([+\-#~])?\s*([^(]+?)\s*\((.*?)\)(?:\s*:\s*(.+))?$/.exec(line)
      const paramsText = m?.[3]?.trim() ?? ""
      return {
        name: (m?.[2] ?? line).trim(),
        returnType: m?.[4]?.trim(),
        visibility: parseVisibility(m?.[1]),
        params: paramsText
          ? paramsText.split(",").map((p) => {
              const [name, type] = p.split(":").map((x) => x.trim())
              return { name: name || "param", type: type || undefined }
            })
          : [],
      }
    })
}

const SHAPE_OPTIONS: { value: NodeShape; label: string }[] = [
  { value: "rectangle", label: "Rectangle" },
  { value: "square", label: "Square" },
  { value: "circle", label: "Circle" },
  { value: "diamond", label: "Diamond" },
  { value: "cylinder", label: "Cylinder" },
]

interface NodeConfigPanelProps {
  selectedNode: Node | null
  onClose: () => void
  onUpdateNode: (id: string, data: Record<string, unknown>) => void
  onPatchNode: (id: string, patch: { shape?: NodeShape; width?: number; height?: number }) => void
  onDeleteNode: (id: string) => void
  onDuplicateNode: (id: string) => void
  /** Merged onto root; use e.g. `border-l-0` when the parent column draws the left edge. */
  className?: string
}

export function NodeConfigPanel({
  selectedNode,
  onClose,
  onUpdateNode,
  onPatchNode,
  onDeleteNode,
  onDuplicateNode,
  className,
}: NodeConfigPanelProps) {
  const customNodes = useCustomNodesStore((s) => s.customNodes)

  if (!selectedNode) {
    return (
      <div
        className={cn(
          "box-border flex h-full min-h-0 w-full min-w-0 max-w-full flex-col items-center justify-center overflow-hidden border-l border-border bg-card p-6 sm:p-8",
          className
        )}
      >
        <div className="text-center space-y-2">
          <p className="text-sm font-medium text-muted-foreground">Node Properties</p>
          <p className="text-xs text-muted-foreground">
            Select a node on the canvas to view and edit its configuration, or add nodes from the library.
          </p>
        </div>
      </div>
    )
  }

  const nodeData = selectedNode.data as Record<string, unknown>
  const nodeKind = nodeData.nodeKind as string | undefined
  const def = nodeKind ? getNodeById(nodeKind, customNodes) : null
  const shape = ((selectedNode as { shape?: NodeShape }).shape ?? "rectangle") as NodeShape
  const nodeWidth = (selectedNode as { width?: number }).width ?? DEFAULT_NODE_WIDTH
  const nodeHeight = (selectedNode as { height?: number }).height ?? DEFAULT_NODE_HEIGHT
  const config = (nodeData.config as Record<string, unknown>) ?? {}
  const uml = ((nodeData.uml as Record<string, unknown> | undefined) ?? {}) as {
    stereotype?: string
    attributes?: UmlAttribute[]
    methods?: UmlMethod[]
    note?: string
    packageName?: string
  }
  const configFields = def?.configFields ?? []
  const isUmlNode = typeof nodeKind === "string" && nodeKind.startsWith("uml-")
  const isUmlClassLike =
    nodeKind === "uml-class" ||
    nodeKind === "uml-interface" ||
    nodeKind === "uml-abstract" ||
    nodeKind === "uml-enum" ||
    nodeKind === "uml-entity" ||
    nodeKind === "uml-value-object" ||
    nodeKind === "uml-service" ||
    nodeKind === "uml-repository" ||
    nodeKind === "uml-table"

  const updateConfig = (key: string, value: unknown) => {
    const next = { ...config, [key]: value }
    onUpdateNode(selectedNode.id, { ...nodeData, config: next })
  }

  const renderField = (field: NodeConfigField) => {
    const value = config[field.key] ?? field.defaultValue
    const id = `config-${field.key}`

    switch (field.type) {
      case "text":
        return (
          <Input
            id={id}
            className="min-w-0 w-full max-w-full"
            value={(value as string) ?? ""}
            onChange={(e) => updateConfig(field.key, e.target.value)}
            placeholder={field.placeholder}
          />
        )
      case "number":
        return (
          <Input
            id={id}
            className="min-w-0 w-full max-w-full"
            type="number"
            value={(value as number) ?? ""}
            onChange={(e) => updateConfig(field.key, e.target.value ? Number(e.target.value) : undefined)}
            placeholder={field.placeholder}
          />
        )
      case "textarea":
        return (
          <Textarea
            id={id}
            className="min-w-0 w-full max-w-full"
            value={(value as string) ?? ""}
            onChange={(e) => updateConfig(field.key, e.target.value)}
            placeholder={field.placeholder}
            rows={3}
          />
        )
      case "switch":
        return (
          <Switch
            checked={(value as boolean) ?? false}
            onCheckedChange={(v) => updateConfig(field.key, v)}
          />
        )
      case "select":
        return (
          <Select
            value={(value as string) ?? ""}
            onValueChange={(v) => updateConfig(field.key, v)}
          >
            <SelectTrigger id={id} className="w-full min-w-0 max-w-full">
              <SelectValue placeholder={`Select ${field.label}`} />
            </SelectTrigger>
            <SelectContent>
              {(field.options ?? []).map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )
      case "secret":
        return (
          <Input
            id={id}
            className="min-w-0 w-full max-w-full"
            type="password"
            value={(value as string) ?? ""}
            onChange={(e) => updateConfig(field.key, e.target.value)}
            placeholder={field.placeholder}
          />
        )
      default:
        return null
    }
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
          <h3 className="truncate text-sm font-semibold">Node Properties</h3>
          <p className="truncate text-xs capitalize text-muted-foreground">
            {def?.kind ?? selectedNode.type} node
          </p>
        </div>
        <div className="flex shrink-0 gap-1">
          <Button variant="ghost" size="icon" onClick={() => onDuplicateNode(selectedNode.id)} title="Duplicate">
            <Copy className="w-4 h-4" />
          </Button>
          <Button variant="ghost" size="icon" onClick={onClose}>
            <X className="w-4 h-4" />
          </Button>
        </div>
      </div>

      <form
        className="min-h-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto p-4"
        onSubmit={(e) => e.preventDefault()}
      >
        <div className="min-w-0 space-y-2">
          <Label htmlFor="node-shape">Shape</Label>
          <Select
            value={shape}
            onValueChange={(v) => {
              const next = v as NodeShape
              if (next === "square") {
                const s = Math.min(nodeWidth, nodeHeight)
                onPatchNode(selectedNode.id, { shape: next, width: s, height: s })
              } else if (isUmlNode && next === "rectangle") {
                onPatchNode(selectedNode.id, { shape: next, width: Math.max(nodeWidth, UML_CLASS_NODE_WIDTH) })
              } else {
                onPatchNode(selectedNode.id, { shape: next })
              }
            }}
          >
            <SelectTrigger id="node-shape" className="w-full min-w-0 max-w-full">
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
        <div className="grid min-w-0 grid-cols-2 gap-3">
          <div className="min-w-0 space-y-2">
            <Label htmlFor="node-w">Width</Label>
            <Input
              id="node-w"
              type="number"
              className="min-w-0"
              min={48}
              max={400}
              value={nodeWidth}
              onChange={(e) => {
                const w = Number(e.target.value)
                if (Number.isNaN(w)) return
                if (shape === "square") onPatchNode(selectedNode.id, { width: w, height: w })
                else onPatchNode(selectedNode.id, { width: w })
              }}
            />
          </div>
          <div className="min-w-0 space-y-2">
            <Label htmlFor="node-h">Height</Label>
            <Input
              id="node-h"
              type="number"
              className="min-w-0"
              min={48}
              max={400}
              value={nodeHeight}
              disabled={shape === "square"}
              onChange={(e) => {
                const h = Number(e.target.value)
                if (Number.isNaN(h)) return
                onPatchNode(selectedNode.id, { height: h })
              }}
            />
          </div>
        </div>
        <div className="min-w-0 space-y-2">
          <Label htmlFor="node-label">Label</Label>
          <Input
            id="node-label"
            className="min-w-0 w-full max-w-full"
            value={(nodeData.label as string) ?? ""}
            onChange={(e) => onUpdateNode(selectedNode.id, { ...nodeData, label: e.target.value })}
          />
        </div>
        <div className="min-w-0 space-y-2">
          <Label htmlFor="node-description">Description</Label>
          <Textarea
            id="node-description"
            className="min-h-[4rem] min-w-0 w-full max-w-full resize-y"
            value={(nodeData.description as string) ?? ""}
            onChange={(e) => onUpdateNode(selectedNode.id, { ...nodeData, description: e.target.value })}
            placeholder="Add a description..."
            rows={2}
          />
        </div>

        {isUmlClassLike && (
          <div className="space-y-4 border-t border-border pt-2">
            <div className="min-w-0 space-y-2">
              <Label htmlFor="uml-stereotype">Stereotype</Label>
              <Select
                value={typeof uml.stereotype === "string" && uml.stereotype ? uml.stereotype : "class"}
                onValueChange={(v) =>
                  onUpdateNode(selectedNode.id, {
                    ...nodeData,
                    uml: { ...uml, stereotype: v === "class" ? "" : v },
                  })
                }
              >
                <SelectTrigger id="uml-stereotype" className="w-full min-w-0 max-w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="class">Class</SelectItem>
                  <SelectItem value="interface">Interface</SelectItem>
                  <SelectItem value="abstract">Abstract</SelectItem>
                  <SelectItem value="enum">Enum</SelectItem>
                  <SelectItem value="entity">Entity</SelectItem>
                  <SelectItem value="value-object">Value Object</SelectItem>
                  <SelectItem value="service">Service</SelectItem>
                  <SelectItem value="repository">Repository</SelectItem>
                  <SelectItem value="table">Table</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor="uml-attributes">Attributes</Label>
              <Textarea
                id="uml-attributes"
                className="min-h-[7rem] min-w-0 w-full max-w-full resize-y font-mono text-xs"
                value={attributesToText(uml.attributes)}
                onChange={(e) =>
                  onUpdateNode(selectedNode.id, {
                    ...nodeData,
                    uml: { ...uml, attributes: parseAttributes(e.target.value) },
                  })
                }
                placeholder={"+ id: string\n+ total: number"}
                rows={5}
              />
            </div>
            <div className="min-w-0 space-y-2">
              <Label htmlFor="uml-methods">Methods</Label>
              <Textarea
                id="uml-methods"
                className="min-h-[7rem] min-w-0 w-full max-w-full resize-y font-mono text-xs"
                value={methodsToText(uml.methods)}
                onChange={(e) =>
                  onUpdateNode(selectedNode.id, {
                    ...nodeData,
                    uml: { ...uml, methods: parseMethods(e.target.value) },
                  })
                }
                placeholder={"+ createOrder(userId: string): Order\n+ cancel(): void"}
                rows={5}
              />
            </div>
          </div>
        )}

        {nodeKind === "uml-note" && (
          <div className="space-y-4 border-t border-border pt-2">
            <div className="min-w-0 space-y-2">
              <Label htmlFor="uml-note">Note</Label>
              <Textarea
                id="uml-note"
                className="min-h-[7rem] min-w-0 w-full max-w-full resize-y"
                value={typeof uml.note === "string" ? uml.note : ""}
                onChange={(e) =>
                  onUpdateNode(selectedNode.id, {
                    ...nodeData,
                    uml: { ...uml, note: e.target.value },
                  })
                }
                placeholder="Add note text..."
                rows={5}
              />
            </div>
          </div>
        )}

        {nodeKind === "uml-package" && (
          <div className="space-y-4 border-t border-border pt-2">
            <div className="min-w-0 space-y-2">
              <Label htmlFor="uml-package-name">Package Name</Label>
              <Input
                id="uml-package-name"
                className="min-w-0 w-full max-w-full"
                value={typeof uml.packageName === "string" ? uml.packageName : ""}
                onChange={(e) =>
                  onUpdateNode(selectedNode.id, {
                    ...nodeData,
                    uml: { ...uml, packageName: e.target.value },
                  })
                }
                placeholder="Sales"
              />
            </div>
          </div>
        )}

        {configFields.length > 0 && (
          <div className="space-y-4 pt-2 border-t border-border">
            <h4 className="text-xs font-semibold text-muted-foreground uppercase">Configuration</h4>
            {configFields.map((field) => (
              <div key={field.key} className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor={`config-${field.key}`}>{field.label}</Label>
                  {field.required && <span className="text-xs text-destructive">Required</span>}
                </div>
                {field.type === "switch" ? (
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{field.label}</span>
                    {renderField(field)}
                  </div>
                ) : (
                  renderField(field)
                )}
              </div>
            ))}
          </div>
        )}
      </form>

      <div className="p-4 border-t border-border shrink-0 bg-card">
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
