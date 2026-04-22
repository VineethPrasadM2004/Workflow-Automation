/**
 * Starter templates with distinct triggers, conditions, and actions.
 * Each template represents a different FinOps automation pattern.
 */

function createNode(id: string, type: string, nodeKind: string, label: string, x: number, y: number, config: Record<string, unknown> = {}) {
  return {
    id,
    type,
    position: { x, y },
    data: {
      nodeKind,
      label,
      description: "",
      status: "idle",
      config: { ...config },
    },
  }
}

function createEdge(id: string, source: string, target: string) {
  return { id, source, target }
}

export const STARTER_TEMPLATES = [
  {
    name: "Cost Anomaly Response",
    description: "Detect cost anomalies and send alerts. Uses anomaly trigger with score-based conditions.",
    category: "Alerts",
    tags: ["anomaly", "alert", "cost"],
    nodes: [
      createNode("t1-trigger", "trigger", "anomaly-trigger", "Anomaly Detection", 100, 150, { active: true }),
      createNode("t1-condition", "condition", "anomaly-score-condition", "Score Threshold", 320, 150, { scoreThreshold: 0.8, severityLevel: "high" }),
      createNode("t1-action", "action", "send-alert", "Send Alert", 540, 150, { severity: "high" }),
    ],
    edges: [
      createEdge("e1-1", "t1-trigger", "t1-condition"),
      createEdge("e1-2", "t1-condition", "t1-action"),
    ].map((e, i) => ({ ...e, id: `edge-${Date.now()}-${i}` })),
  },
  {
    name: "Idle Resource Cleanup",
    description: "Identify idle resources and mark for review. Uses idle-resource trigger and condition.",
    category: "Optimization",
    tags: ["idle", "cleanup", "resources"],
    nodes: [
      createNode("t2-trigger", "trigger", "idle-resource-trigger", "Idle Resource Scan", 100, 150, { active: true }),
      createNode("t2-condition", "condition", "idle-resource-condition", "Idle Threshold", 320, 150, { operator: "gt", threshold: 60 }),
      createNode("t2-action", "action", "mark-for-review", "Mark for Review", 540, 150),
    ],
    edges: [
      createEdge("e2-1", "t2-trigger", "t2-condition"),
      createEdge("e2-2", "t2-condition", "t2-action"),
    ].map((e, i) => ({ ...e, id: `edge-${Date.now() + 1}-${i}` })),
  },
  {
    name: "Budget Threshold Monitoring",
    description: "Monitor budget thresholds and create alerts when exceeded.",
    category: "Budget",
    tags: ["budget", "threshold", "alert"],
    nodes: [
      createNode("t3-trigger", "trigger", "budget-threshold-trigger", "Budget Threshold", 100, 150, { scope: "service", thresholdType: "percentage", active: true }),
      createNode("t3-condition", "condition", "budget-exceeded-condition", "Budget Exceeded", 340, 150),
      createNode("t3-action", "action", "create-budget-alert", "Create Budget Alert", 560, 150),
    ],
    edges: [
      createEdge("e3-1", "t3-trigger", "t3-condition"),
      createEdge("e3-2", "t3-condition", "t3-action"),
    ].map((e, i) => ({ ...e, id: `edge-${Date.now() + 2}-${i}` })),
  },
  {
    name: "Forecast Risk Alert",
    description: "Detect forecast risk and trigger AI analysis or alerts.",
    category: "Forecast",
    tags: ["forecast", "risk", "ai"],
    nodes: [
      createNode("t4-trigger", "trigger", "cost-spike-trigger", "Cost Spike Monitor", 100, 150, { active: true }),
      createNode("t4-condition", "condition", "forecast-risk-condition", "Forecast Risk", 320, 150),
      createNode("t4-action", "action", "trigger-ai-analysis", "AI Analysis", 540, 150, { analysisType: "forecast" }),
    ],
    edges: [
      createEdge("e4-1", "t4-trigger", "t4-condition"),
      createEdge("e4-2", "t4-condition", "t4-action"),
    ].map((e, i) => ({ ...e, id: `edge-${Date.now() + 3}-${i}` })),
  },
  {
    name: "Scheduled Cost Report",
    description: "Run on schedule, check cost threshold, and send alerts.",
    category: "Reporting",
    tags: ["schedule", "report", "cost"],
    nodes: [
      createNode("t5-trigger", "trigger", "schedule-trigger", "Daily Schedule", 100, 150, { cron: "0 9 * * *", timezone: "UTC", active: true }),
      createNode("t5-condition", "condition", "cost-threshold-condition", "Cost Threshold", 320, 150, { metric: "total", operator: "gt", period: "30d" }),
      createNode("t5-action", "action", "send-alert", "Send Report", 540, 150, { severity: "medium" }),
    ],
    edges: [
      createEdge("e5-1", "t5-trigger", "t5-condition"),
      createEdge("e5-2", "t5-condition", "t5-action"),
    ].map((e, i) => ({ ...e, id: `edge-${Date.now() + 4}-${i}` })),
  },
  {
    name: "Webhook to Incident",
    description: "Receive webhook, evaluate with custom expression, create incident.",
    category: "Integration",
    tags: ["webhook", "incident", "integration"],
    nodes: [
      createNode("t6-trigger", "trigger", "webhook-trigger", "Webhook", 100, 150, { endpointKey: "incident-webhook", active: true }),
      createNode("t6-condition", "condition", "custom-expression-condition", "Expression", 320, 150, { expression: "payload.severity == 'high'" }),
      createNode("t6-action", "action", "create-incident", "Create Incident", 540, 150, { severity: "high" }),
    ],
    edges: [
      createEdge("e6-1", "t6-trigger", "t6-condition"),
      createEdge("e6-2", "t6-condition", "t6-action"),
    ].map((e, i) => ({ ...e, id: `edge-${Date.now() + 5}-${i}` })),
  },
]

export function getStarterTemplatesWithIds(seed: string) {
  return STARTER_TEMPLATES.map((t, idx) => {
    const idBase = `tmpl-${idx}-${seed}`
    const nodeIdMap = new Map<string, string>()
    const newNodes = t.nodes.map((n, i) => {
      const newId = `node-${idBase}-${i}`
      nodeIdMap.set(n.id, newId)
      return { ...n, id: newId }
    })
    const newEdges = t.edges.map((e, i) => ({
      ...e,
      id: `edge-${idBase}-${i}`,
      source: nodeIdMap.get(e.source) ?? e.source,
      target: nodeIdMap.get(e.target) ?? e.target,
    }))
    return { ...t, nodes: newNodes, edges: newEdges }
  })
}
