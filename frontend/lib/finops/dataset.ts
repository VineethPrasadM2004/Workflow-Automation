import "server-only"

import type {
  AnomalyRecord,
  BudgetRecord,
  CostRecord,
  ForecastRecord,
  RecommendationRecord,
  ResourceInsightRecord,
} from "./types"

import {
  buildAnomalies,
  buildBudgets,
  buildForecast,
  buildRecommendations,
  buildResourceInsights,
  defaultDateRange,
  generateCostRecords,
} from "./mock"

/**
 * FinOps seeded dataset
 * - Generated once per server/runtime instance
 * - Deterministic for a given seed + date range
 *
 * Change `FINOPS_DATASET_SEED` to reshuffle the dataset while keeping it stable.
 */
export const FINOPS_DATASET_SEED = Number(process.env.NEXT_PUBLIC_FINOPS_DATASET_SEED ?? process.env.FINOPS_DATASET_SEED ?? 20260331)

export const FINOPS_DATE_RANGE = (() => {
  // Keep the date window aligned with UI expectations (recent history + current period).
  // Uses a stable last-30-days window ending "today" in UTC.
  return defaultDateRange()
})()

const COST_RECORDS: CostRecord[] = generateCostRecords({
  from: FINOPS_DATE_RANGE.from,
  to: FINOPS_DATE_RANGE.to,
  seed: FINOPS_DATASET_SEED,
})

const ANOMALIES: AnomalyRecord[] = buildAnomalies({
  from: FINOPS_DATE_RANGE.from,
  to: FINOPS_DATE_RANGE.to,
  seed: FINOPS_DATASET_SEED + 11,
})

const RECOMMENDATIONS: RecommendationRecord[] = buildRecommendations(FINOPS_DATASET_SEED + 22)

const FORECAST: ForecastRecord[] = buildForecast(FINOPS_DATE_RANGE.period, undefined)

const RESOURCES: ResourceInsightRecord[] = buildResourceInsights(FINOPS_DATASET_SEED + 33)

const BUDGETS: BudgetRecord[] = buildBudgets(FINOPS_DATE_RANGE.period)

export function getFinOpsDataset() {
  return {
    seed: FINOPS_DATASET_SEED,
    range: FINOPS_DATE_RANGE,
    costRecords: COST_RECORDS,
    anomalies: ANOMALIES,
    recommendations: RECOMMENDATIONS,
    forecast: FORECAST,
    resources: RESOURCES,
    budgets: BUDGETS,
  }
}

