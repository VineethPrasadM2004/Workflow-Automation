type TriggerType = "manual" | "webhook" | "schedule"

type ExecStatus = "queued" | "running" | "success" | "failed" | "retrying" | "cancelled"
type NodeStatus = "skipped" | "running" | "success" | "failed"

type GraphNode = {
  id: string
  type: string
  data?: {
    config?: Record<string, unknown>
    [k: string]: unknown
  }
}

type GraphEdge = {
  id?: string
  source: string
  target: string
}

function shouldFailNode(node: GraphNode): { fail: boolean; message: string } {
  const cfg = node.data?.config ?? {}
  const v = cfg["simulateFail"]
  if (v === true) return { fail: true, message: "simulateFail=true" }
  if (v === "true") return { fail: true, message: "simulateFail=\"true\"" }

  const v2 = cfg["fail"]
  if (v2 === true) return { fail: true, message: "config.fail=true" }
  if (v2 === "true") return { fail: true, message: "config.fail=\"true\"" }

  return { fail: false, message: "" }
}

function computePlan(nodes: GraphNode[], edges: GraphEdge[]): string[] {
  // Topological execution plan (DAG) based on edges.
  // If the graph is malformed (cycle), we still return a best-effort order.
  const nodeOrder = nodes.map((n) => n.id)
  const indegree = new Map<string, number>()
  const outgoing = new Map<string, GraphEdge[]>()

  for (const n of nodes) {
    indegree.set(n.id, 0)
    outgoing.set(n.id, [])
  }

  for (const e of edges) {
    if (!indegree.has(e.source) || !indegree.has(e.target)) continue
    outgoing.get(e.source)?.push(e)
    indegree.set(e.target, (indegree.get(e.target) ?? 0) + 1)
  }

  // Stable queue: use the nodes array order.
  const q: string[] = nodeOrder.filter((id) => (indegree.get(id) ?? 0) === 0)
  if (q.length === 0 && nodeOrder.length > 0) q.push(nodeOrder[0])

  const plan: string[] = []
  const indegreeWork = new Map(indegree)

  while (q.length) {
    const id = q.shift()!
    if (plan.includes(id)) continue
    plan.push(id)

    for (const e of outgoing.get(id) ?? []) {
      const next = e.target
      indegreeWork.set(next, (indegreeWork.get(next) ?? 0) - 1)
      if ((indegreeWork.get(next) ?? 0) === 0) q.push(next)
    }
  }

  // If cycle prevented full traversal, append remaining nodes deterministically.
  for (const id of nodeOrder) {
    if (!plan.includes(id)) plan.push(id)
  }
  return plan
}

export async function runExecutionSync(params: {
  prisma: any
  executionId: string
  nodesSnapshot: any[]
  edgesSnapshot: any[]
  triggerPayload?: Record<string, unknown>
}) {
  const { prisma, executionId, nodesSnapshot, edgesSnapshot, triggerPayload } = params

  const nodes = (Array.isArray(nodesSnapshot) ? nodesSnapshot : []) as GraphNode[]
  const edges = (Array.isArray(edgesSnapshot) ? edgesSnapshot : []) as GraphEdge[]

  const startedAt = new Date()

  // Mark execution as running.
  await prisma.workflowExecution.update({
    where: { id: executionId },
    data: { status: "running" as ExecStatus, startedAt },
  })

  // Pre-create node executions so "skipped" can be shown for nodes not reached.
  const plan = computePlan(nodes, edges)
  const planSet = new Set(plan)

  // Pre-create node executions so the UI can show skipped/remaining nodes later.
  await prisma.nodeExecution.createMany?.({
    data: nodes.map((n) => ({
      executionId,
      nodeId: n.id,
      nodeType: String(n.type ?? ""),
      status: "skipped" as NodeStatus,
      startedAt,
      endedAt: null,
      output: null,
      error: null,
    })),
  })

  // Some Prisma versions don't expose createMany on this dynamic client; fallback to per-row.
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
  const hasCreateMany = typeof prisma.nodeExecution?.createMany === "function"
  if (!hasCreateMany) {
    for (const n of nodes) {
      await prisma.nodeExecution.create({
        data: {
          executionId,
          nodeId: n.id,
          nodeType: String(n.type ?? ""),
          status: "skipped" as NodeStatus,
          startedAt,
          endedAt: null,
          output: null,
          error: null,
        },
      })
    }
  }

  const nodeById = new Map(nodes.map((n) => [n.id, n]))

  const updateNodeExecutionByNodeId = async (nodeId: string, data: Record<string, unknown>) => {
    const existing = await prisma.nodeExecution.findFirst({
      where: { executionId, nodeId },
      select: { id: true },
    })
    if (!existing) return
    await prisma.nodeExecution.update({
      where: { id: existing.id },
      data,
    })
  }
  let executionStatus: ExecStatus = "success"
  let executionErrorMessage: string | null = null
  const endedAtAt = () => new Date()

  const failFirstNodeId = triggerPayload?.["simulateFailFirstNode"] === true ? plan[0] : null
  const failNodeIds = Array.isArray(triggerPayload?.["failNodeIds"])
    ? (triggerPayload?.["failNodeIds"] as any[]).map((v) => String(v))
    : []

  for (const nodeId of plan) {
    const node = nodeById.get(nodeId)
    if (!node) continue

    const nodeStartedAt = new Date()
    await updateNodeExecutionByNodeId(nodeId, {
      status: "running" as NodeStatus,
      startedAt: nodeStartedAt,
      endedAt: null,
      output: null,
      error: null,
    })

    await prisma.executionLog.create?.({
      data: {
        executionId,
        nodeId,
        level: "info",
        message: `Starting node ${nodeId}`,
        timestamp: new Date(),
      },
    })

    const fail = (() => {
      if (failFirstNodeId && nodeId === failFirstNodeId) return { fail: true, message: "simulateFailFirstNode=true" }
      if (failNodeIds.length && failNodeIds.includes(nodeId)) return { fail: true, message: `failNodeIds includes ${nodeId}` }
      return shouldFailNode(node)
    })()
    if (fail.fail) {
      const nodeEndedAt = endedAtAt()
      await updateNodeExecutionByNodeId(nodeId, {
        status: "failed" as NodeStatus,
        endedAt: nodeEndedAt,
        output: null,
        error: fail.message,
      })
      await prisma.executionLog.create?.({
        data: {
          executionId,
          nodeId,
          level: "error",
          message: `Node failed: ${fail.message}`,
          timestamp: nodeEndedAt,
        },
      })

      executionStatus = "failed"
      executionErrorMessage = fail.message
      break
    }

    const nodeEndedAt = endedAtAt()
    await updateNodeExecutionByNodeId(nodeId, {
      status: "success" as NodeStatus,
      endedAt: nodeEndedAt,
      output: { ok: true },
      error: null,
    })
    await prisma.executionLog.create?.({
      data: {
        executionId,
        nodeId,
        level: "success",
        message: "Node executed successfully",
        timestamp: nodeEndedAt,
      },
    })
  }

  const finishedAt = new Date()
  await prisma.workflowExecution.update({
    where: { id: executionId },
    data: {
      status: executionStatus,
      endedAt: finishedAt,
      errorMessage: executionErrorMessage,
    },
  })
}

