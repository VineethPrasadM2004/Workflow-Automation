export interface WorkflowNode {
  id: string
  type: string
  position: { x: number; y: number }
  data: Record<string, unknown>
}

export interface WorkflowEdge {
  id: string
  source: string
  target: string
  sourceHandle?: string
  targetHandle?: string
  label?: string
  data?: Record<string, unknown>
}

export interface ValidationResult {
  valid: boolean
  errors: { code: string; message: string; nodeId?: string }[]
  warnings: { code: string; message: string; nodeId?: string }[]
}

/** Detect cycles in graph (DFS) */
function hasCycle(nodes: WorkflowNode[], edges: WorkflowEdge[]): { hasCycle: boolean; nodeIds?: string[] } {
  const adj = new Map<string, string[]>()
  nodes.forEach((n) => adj.set(n.id, []))
  edges.forEach((e) => {
    const list = adj.get(e.source) ?? []
    list.push(e.target)
    adj.set(e.source, list)
  })

  const visited = new Set<string>()
  const recStack = new Set<string>()
  const path: string[] = []

  function dfs(id: string): boolean {
    visited.add(id)
    recStack.add(id)
    path.push(id)

    for (const next of adj.get(id) ?? []) {
      if (!visited.has(next)) {
        if (dfs(next)) return true
      } else if (recStack.has(next)) {
        path.push(next)
        return true
      }
    }
    recStack.delete(id)
    path.pop()
    return false
  }

  for (const n of nodes) {
    if (!visited.has(n.id) && dfs(n.id)) {
      return { hasCycle: true, nodeIds: path }
    }
  }
  return { hasCycle: false }
}

export function validateWorkflow(nodes: WorkflowNode[], edges: WorkflowEdge[]): ValidationResult {
  const errors: ValidationResult["errors"] = []
  const warnings: ValidationResult["warnings"] = []

  const nodeIds = new Set(nodes.map((n) => n.id))
  const triggerNodes = nodes.filter((n) => n.type === "trigger")
  const conditionNodes = nodes.filter((n) => n.type === "condition")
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

  // Invalid edge blocking: trigger->trigger, action->trigger
  edges.forEach((e) => {
    const src = nodes.find((n) => n.id === e.source)
    const tgt = nodes.find((n) => n.id === e.target)
    if (src?.type === "trigger" && tgt?.type === "trigger") {
      errors.push({ code: "INVALID_CONNECTION", message: "Triggers cannot connect to triggers", nodeId: e.source })
    }
    if (src?.type === "action" && tgt?.type === "trigger") {
      errors.push({ code: "INVALID_CONNECTION", message: "Actions cannot connect to triggers", nodeId: e.source })
    }
    if (tgt?.type === "trigger") {
      errors.push({ code: "INVALID_CONNECTION", message: "Triggers cannot have incoming edges", nodeId: e.target })
    }
  })

  const targets = new Set(edges.map((e) => e.target))
  const sources = new Set(edges.map((e) => e.source))
  const hasIncoming = (id: string) => targets.has(id)
  const hasOutgoing = (id: string) => sources.has(id)

  nodes.forEach((n) => {
    if (n.type !== "trigger" && !hasIncoming(n.id)) {
      warnings.push({ code: "ORPHAN_NODE", message: "Node has no incoming edges", nodeId: n.id })
    }
    if (n.type !== "action" && !hasOutgoing(n.id)) {
      warnings.push({ code: "DEAD_END", message: "Node has no outgoing edges", nodeId: n.id })
    }
  })

  const reachableFromTriggers = new Set<string>()
  triggerNodes.forEach((t) => reachableFromTriggers.add(t.id))
  let changed = true
  while (changed) {
    changed = false
    edges.forEach((e) => {
      if (reachableFromTriggers.has(e.source) && !reachableFromTriggers.has(e.target)) {
        reachableFromTriggers.add(e.target)
        changed = true
      }
    })
  }

  const unreachable = nodes.filter((n) => !reachableFromTriggers.has(n.id) && n.type !== "trigger")
  if (unreachable.length > 0) {
    unreachable.forEach((n) => {
      warnings.push({ code: "UNREACHABLE", message: "Node is not reachable from any trigger", nodeId: n.id })
    })
  }

  // Cycles are allowed in the Builder (layout + execution plan are best-effort).
  // Keep this as a warning so users can still validate cyclic diagrams.
  const cycleResult = hasCycle(nodes, edges)
  if (cycleResult.hasCycle && cycleResult.nodeIds?.length) {
    warnings.push({
      code: "CYCLE_DETECTED",
      message: "Workflow contains a cycle. Execution order is best-effort; rendering is supported.",
      nodeId: cycleResult.nodeIds[0],
    })
  }

  // Branch completeness: conditions should have true/false outputs when branching
  conditionNodes.forEach((n) => {
    const outgoing = edges.filter((e) => e.source === n.id)
    if (outgoing.length === 1) {
      warnings.push({
        code: "INCOMPLETE_BRANCH",
        message: "Condition nodes typically have two outputs (true/false). Consider adding both branches.",
        nodeId: n.id,
      })
    }
  })

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  }
}

