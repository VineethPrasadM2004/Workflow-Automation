import type { Node } from "@xyflow/react"

export interface ValidationIssue {
  code: string
  message: string
  nodeId?: string
}

export interface ValidationResult {
  valid: boolean
  errors: ValidationIssue[]
  warnings: ValidationIssue[]
}

export function validateWorkflowGraph(nodes: Node[], edges: { source: string; target: string }[]): ValidationResult {
  const errors: ValidationIssue[] = []
  const warnings: ValidationIssue[] = []

  const nodeIds = new Set(nodes.map((n) => n.id))
  const triggerNodes = nodes.filter((n) => n.type === "trigger")
  const actionNodes = nodes.filter((n) => n.type === "action")

  if (nodes.length === 0) {
    errors.push({ code: "EMPTY_GRAPH", message: "Workflow must have at least one node" })
  }

  if (triggerNodes.length === 0 && nodes.length > 0) {
    errors.push({ code: "NO_TRIGGER", message: "Workflow must have at least one trigger node" })
  }

  if (actionNodes.length === 0 && nodes.length > 0) {
    errors.push({ code: "NO_ACTION", message: "Workflow must have at least one action node" })
  }

  triggerNodes.forEach((n) => {
    const hasIncoming = edges.some((e) => e.target === n.id)
    if (hasIncoming) {
      errors.push({ code: "TRIGGER_INCOMING", message: "Trigger nodes cannot have incoming edges", nodeId: n.id })
    }
  })

  edges.forEach((e) => {
    if (!nodeIds.has(e.source)) {
      errors.push({ code: "INVALID_EDGE", message: `Edge references non-existent source node: ${e.source}` })
    }
    if (!nodeIds.has(e.target)) {
      errors.push({ code: "INVALID_EDGE", message: `Edge references non-existent target node: ${e.target}` })
    }
  })

  const targets = new Set(edges.map((e) => e.target))
  const sources = new Set(edges.map((e) => e.source))

  nodes.forEach((n) => {
    if (n.type !== "trigger" && !targets.has(n.id)) {
      warnings.push({ code: "ORPHAN_NODE", message: "Node has no incoming edges", nodeId: n.id })
    }
    if (n.type !== "action" && !sources.has(n.id)) {
      warnings.push({ code: "DEAD_END", message: "Node has no outgoing edges", nodeId: n.id })
    }
  })

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  }
}
