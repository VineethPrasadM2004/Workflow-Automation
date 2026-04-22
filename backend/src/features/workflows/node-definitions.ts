/**
 * Serializable node definitions for the workflow builder.
 * Icon is a string identifier; frontend maps to LucideIcon.
 */
export interface NodeConfigField {
  key: string
  label: string
  type: "text" | "number" | "select" | "textarea" | "switch" | "secret"
  required?: boolean
  placeholder?: string
  options?: { value: string; label: string }[]
  defaultValue?: string | number | boolean
}

export interface NodeDefinition {
  id: string
  kind: "trigger" | "condition" | "action"
  label: string
  icon: string // Lucide icon name, e.g. "Webhook", "Play"
  description?: string
  defaultConfig: Record<string, unknown>
  configFields: NodeConfigField[]
}

export const NODE_REGISTRY: NodeDefinition[] = [
  // Triggers
  {
    id: "manual-trigger",
    kind: "trigger",
    label: "Manual Trigger",
    icon: "Play",
    description: "Start workflow manually",
    defaultConfig: { active: true },
    configFields: [{ key: "active", label: "Active", type: "switch", defaultValue: true }],
  },
  {
    id: "webhook-trigger",
    kind: "trigger",
    label: "Webhook Trigger",
    icon: "Webhook",
    description: "Receives incoming HTTP requests",
    defaultConfig: { endpointKey: "", dedupEnabled: false },
    configFields: [
      { key: "endpointKey", label: "Endpoint Key", type: "text", required: true, placeholder: "webhook-key" },
      { key: "secretRef", label: "Secret Reference", type: "secret", placeholder: "whsec_xxx" },
      { key: "acceptedEventType", label: "Accepted Event Type", type: "text" },
      { key: "dedupEnabled", label: "Deduplication Enabled", type: "switch", defaultValue: false },
      { key: "dedupWindow", label: "Dedup Window (seconds)", type: "number" },
      { key: "active", label: "Active", type: "switch", defaultValue: true },
    ],
  },
  {
    id: "schedule-trigger",
    kind: "trigger",
    label: "Schedule Trigger",
    icon: "Clock",
    description: "Run on a cron schedule",
    defaultConfig: { cron: "0 9 * * *", timezone: "UTC", active: true },
    configFields: [
      { key: "cron", label: "Cron Expression", type: "text", required: true, placeholder: "0 9 * * *" },
      { key: "timezone", label: "Timezone", type: "text", defaultValue: "UTC" },
      { key: "active", label: "Active", type: "switch", defaultValue: true },
    ],
  },
  {
    id: "budget-threshold-trigger",
    kind: "trigger",
    label: "Budget Threshold Trigger",
    icon: "DollarSign",
    description: "Trigger when budget exceeds threshold",
    defaultConfig: { scope: "service", thresholdType: "percentage", active: true },
    configFields: [
      { key: "scope", label: "Scope", type: "select", options: [{ value: "service", label: "Service" }, { value: "team", label: "Team" }] },
      { key: "thresholdValue", label: "Threshold Value", type: "number", required: true },
      { key: "thresholdType", label: "Threshold Type", type: "select", options: [{ value: "percentage", label: "Percentage" }, { value: "absolute", label: "Absolute" }] },
      { key: "timePeriod", label: "Time Period", type: "select", options: [{ value: "daily", label: "Daily" }, { value: "monthly", label: "Monthly" }] },
      { key: "active", label: "Active", type: "switch", defaultValue: true },
    ],
  },
  {
    id: "cost-spike-trigger",
    kind: "trigger",
    label: "Cost Spike Trigger",
    icon: "TrendingUp",
    description: "Trigger on unexpected cost increase",
    defaultConfig: { active: true },
    configFields: [{ key: "active", label: "Active", type: "switch", defaultValue: true }],
  },
  {
    id: "idle-resource-trigger",
    kind: "trigger",
    label: "Idle Resource Trigger",
    icon: "Server",
    description: "Trigger when idle resources detected",
    defaultConfig: { active: true },
    configFields: [{ key: "active", label: "Active", type: "switch", defaultValue: true }],
  },
  {
    id: "anomaly-trigger",
    kind: "trigger",
    label: "Anomaly Trigger",
    icon: "Activity",
    description: "Trigger on cost anomaly detection",
    defaultConfig: { active: true },
    configFields: [{ key: "active", label: "Active", type: "switch", defaultValue: true }],
  },
  // Conditions
  {
    id: "cost-threshold-condition",
    kind: "condition",
    label: "Cost Threshold Condition",
    icon: "DollarSign",
    description: "Compare cost to threshold",
    defaultConfig: { metric: "total", operator: "gt", period: "30d" },
    configFields: [
      { key: "metric", label: "Metric", type: "select", options: [{ value: "total", label: "Total Cost" }, { value: "service", label: "Per Service" }] },
      { key: "operator", label: "Operator", type: "select", options: [{ value: "gt", label: "Greater Than" }, { value: "lt", label: "Less Than" }, { value: "eq", label: "Equals" }, { value: "gte", label: ">=" }, { value: "lte", label: "<=" }] },
      { key: "threshold", label: "Threshold", type: "number", required: true },
      { key: "period", label: "Period", type: "select", options: [{ value: "7d", label: "7 days" }, { value: "30d", label: "30 days" }] },
    ],
  },
  {
    id: "budget-exceeded-condition",
    kind: "condition",
    label: "Budget Exceeded Condition",
    icon: "AlertCircle",
    description: "Check if budget is exceeded",
    defaultConfig: {},
    configFields: [],
  },
  {
    id: "idle-resource-condition",
    kind: "condition",
    label: "Idle Resource Condition",
    icon: "Server",
    description: "Idle resources above percentage",
    defaultConfig: { operator: "gt", threshold: 60 },
    configFields: [
      { key: "operator", label: "Operator", type: "select", options: [{ value: "gt", label: "Greater Than" }, { value: "lt", label: "Less Than" }] },
      { key: "threshold", label: "Threshold (%)", type: "number", required: true, defaultValue: 60 },
    ],
  },
  {
    id: "utilization-condition",
    kind: "condition",
    label: "Utilization Condition",
    icon: "Percent",
    description: "Resource utilization threshold",
    defaultConfig: { operator: "lt", threshold: 20 },
    configFields: [
      { key: "operator", label: "Operator", type: "select", options: [{ value: "gt", label: "Greater Than" }, { value: "lt", label: "Less Than" }] },
      { key: "threshold", label: "Threshold (%)", type: "number", required: true },
    ],
  },
  {
    id: "spend-trend-condition",
    kind: "condition",
    label: "Spend Trend Condition",
    icon: "TrendingUp",
    description: "Spend trend direction",
    defaultConfig: {},
    configFields: [],
  },
  {
    id: "anomaly-score-condition",
    kind: "condition",
    label: "Anomaly Score Condition",
    icon: "Activity",
    description: "Anomaly score above threshold",
    defaultConfig: { scoreThreshold: 0.8, severityLevel: "high" },
    configFields: [
      { key: "scoreThreshold", label: "Score Threshold", type: "number", defaultValue: 0.8 },
      { key: "serviceFilter", label: "Service Filter", type: "text" },
      { key: "severityLevel", label: "Severity Level", type: "select", options: [{ value: "high", label: "High" }, { value: "medium", label: "Medium" }, { value: "low", label: "Low" }] },
    ],
  },
  {
    id: "forecast-risk-condition",
    kind: "condition",
    label: "Forecast Risk Condition",
    icon: "AlertTriangle",
    description: "Forecast risk above threshold",
    defaultConfig: {},
    configFields: [],
  },
  {
    id: "custom-expression-condition",
    kind: "condition",
    label: "Custom Expression Condition",
    icon: "GitCompare",
    description: "Custom logic expression",
    defaultConfig: { expression: "" },
    configFields: [{ key: "expression", label: "Expression", type: "textarea", required: true, placeholder: "cost > 1000 && service == 'EC2'" }],
  },
  // Actions
  {
    id: "send-alert",
    kind: "action",
    label: "Send Alert",
    icon: "Bell",
    description: "Send notification to channel",
    defaultConfig: { severity: "medium" },
    configFields: [
      { key: "alertChannel", label: "Alert Channel", type: "select", options: [{ value: "slack", label: "Slack" }, { value: "email", label: "Email" }, { value: "teams", label: "Teams" }] },
      { key: "severity", label: "Severity", type: "select", options: [{ value: "high", label: "High" }, { value: "medium", label: "Medium" }, { value: "low", label: "Low" }] },
      { key: "recipients", label: "Recipients", type: "text", placeholder: "#channel, user@example.com" },
      { key: "subjectTemplate", label: "Subject Template", type: "text" },
      { key: "messageTemplate", label: "Message Template", type: "textarea" },
    ],
  },
  {
    id: "create-log-entry",
    kind: "action",
    label: "Create Log Entry",
    icon: "FileText",
    description: "Create audit log entry",
    defaultConfig: {},
    configFields: [{ key: "logLevel", label: "Log Level", type: "select", options: [{ value: "info", label: "Info" }, { value: "warn", label: "Warn" }, { value: "error", label: "Error" }] }],
  },
  {
    id: "generate-recommendation",
    kind: "action",
    label: "Generate Recommendation",
    icon: "Zap",
    description: "Generate optimization recommendation",
    defaultConfig: {},
    configFields: [
      { key: "type", label: "Type", type: "text" },
      { key: "priority", label: "Priority", type: "select", options: [{ value: "high", label: "High" }, { value: "medium", label: "Medium" }, { value: "low", label: "Low" }] },
      { key: "estimatedSavings", label: "Estimated Savings", type: "number" },
      { key: "explanationMode", label: "Explanation Mode", type: "select", options: [{ value: "brief", label: "Brief" }, { value: "detailed", label: "Detailed" }] },
    ],
  },
  {
    id: "trigger-ai-analysis",
    kind: "action",
    label: "Trigger AI Analysis",
    icon: "Cpu",
    description: "Run AI-powered analysis",
    defaultConfig: {},
    configFields: [
      { key: "analysisType", label: "Analysis Type", type: "select", options: [{ value: "anomaly", label: "Anomaly" }, { value: "forecast", label: "Forecast" }, { value: "optimization", label: "Optimization" }] },
      { key: "targetService", label: "Target Service", type: "text" },
      { key: "analysisWindow", label: "Analysis Window (days)", type: "number" },
      { key: "outputDestination", label: "Output Destination", type: "text" },
    ],
  },
  {
    id: "create-budget-alert",
    kind: "action",
    label: "Create Budget Alert",
    icon: "AlertCircle",
    description: "Create budget threshold alert",
    defaultConfig: {},
    configFields: [],
  },
  {
    id: "call-webhook",
    kind: "action",
    label: "Call Webhook",
    icon: "Globe",
    description: "Call external webhook",
    defaultConfig: {},
    configFields: [
      { key: "url", label: "URL", type: "text", required: true, placeholder: "https://api.example.com/hook" },
      { key: "method", label: "Method", type: "select", options: [{ value: "POST", label: "POST" }, { value: "PUT", label: "PUT" }, { value: "GET", label: "GET" }] },
    ],
  },
  {
    id: "call-internal-api",
    kind: "action",
    label: "Call Internal API",
    icon: "ExternalLink",
    description: "Call platform internal API",
    defaultConfig: {},
    configFields: [{ key: "endpoint", label: "Endpoint", type: "text", required: true }],
  },
  {
    id: "create-incident",
    kind: "action",
    label: "Create Incident",
    icon: "Flag",
    description: "Create incident ticket",
    defaultConfig: {},
    configFields: [{ key: "severity", label: "Severity", type: "select", options: [{ value: "critical", label: "Critical" }, { value: "high", label: "High" }, { value: "medium", label: "Medium" }] }],
  },
  {
    id: "mark-for-review",
    kind: "action",
    label: "Mark for Review",
    icon: "ClipboardCheck",
    description: "Mark resource for manual review",
    defaultConfig: {},
    configFields: [],
  },
  {
    id: "delay-wait",
    kind: "action",
    label: "Delay / Wait",
    icon: "Timer",
    description: "Wait before next step",
    defaultConfig: { durationSeconds: 60 },
    configFields: [{ key: "durationSeconds", label: "Duration (seconds)", type: "number", required: true, defaultValue: 60 }],
  },
]

