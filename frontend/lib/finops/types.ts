export type FinOpsEnvironment = "prod" | "staging" | "dev"
export type FinOpsSeverity = "low" | "medium" | "high"
export type FinOpsPriority = "low" | "medium" | "high"

export interface CostRecord {
  service: string
  date: string // ISO yyyy-mm-dd
  cost: number
  cpuUtilization: number
  memoryUtilization: number
  storageUsage: number
  idlePercentage: number
  environment: FinOpsEnvironment
  team: string
  region: string
  resourceType: string
}

export interface AnomalyRecord {
  id: string
  service: string
  date: string // ISO datetime
  anomalyScore: number
  severity: FinOpsSeverity
  expectedCost: number
  actualCost: number
  explanation: string
  relatedExecutionId?: string
  environment?: FinOpsEnvironment
  team?: string
}

export interface RecommendationRecord {
  id: string
  type: "idle-resource" | "overprovisioning" | "anomaly-driven" | "forecast-risk" | "other"
  title: string
  message: string
  service: string
  priority: FinOpsPriority
  estimatedSavings: number
  relatedResourceId?: string
  relatedExecutionId?: string
  details?: Record<string, unknown>
}

export interface ForecastRecord {
  service: string
  period: string // ISO yyyy-mm (month)
  predictedCost: number
  confidence: number // 0..1
}

export interface BudgetRecord {
  id: string
  name: string
  team: string
  environment: FinOpsEnvironment
  period: string // ISO yyyy-mm
  limit: number
  current: number
  predictedEndOfMonth?: number
}

export interface ResourceInsightRecord {
  id: string
  name: string
  service: string
  resourceType: string
  region: string
  environment: FinOpsEnvironment
  team: string
  cost: number
  cpuUtilization: number
  memoryUtilization: number
  idlePercentage: number
  recommendation?: string
  relatedExecutionId?: string
}

export interface FinOpsSummary {
  period: string // ISO yyyy-mm
  totalMonthlySpend: number
  costChangePct: number
  activeServicesCount: number
  idleResourceCount: number
  anomalyCount: number
  estimatedSavings: number
}

export interface SpendPoint {
  date: string // ISO yyyy-mm-dd
  actual: number
  forecast?: number
}

export interface BreakdownPoint {
  key: string
  cost: number
  utilization?: number
}

export interface ExplorerRow {
  service: string
  totalCost: number
  avgDailyCost: number
  growthPct: number
  utilizationPct: number
}

export interface ApiEnvelope<T> {
  data: T
}

