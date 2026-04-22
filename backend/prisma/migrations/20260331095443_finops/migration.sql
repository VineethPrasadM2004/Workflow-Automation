-- CreateTable
CREATE TABLE "FinOpsCostRecord" (
    "id" TEXT NOT NULL,
    "service" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "cost" DOUBLE PRECISION NOT NULL,
    "cpuUtilization" DOUBLE PRECISION NOT NULL,
    "memoryUtilization" DOUBLE PRECISION NOT NULL,
    "storageUsage" DOUBLE PRECISION NOT NULL,
    "idlePercentage" DOUBLE PRECISION NOT NULL,
    "environment" TEXT NOT NULL,
    "team" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinOpsCostRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinOpsAnomaly" (
    "id" TEXT NOT NULL,
    "service" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "anomalyScore" DOUBLE PRECISION NOT NULL,
    "severity" TEXT NOT NULL,
    "expectedCost" DOUBLE PRECISION NOT NULL,
    "actualCost" DOUBLE PRECISION NOT NULL,
    "explanation" TEXT NOT NULL,
    "environment" TEXT,
    "team" TEXT,
    "relatedExecutionId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinOpsAnomaly_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinOpsRecommendation" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "service" TEXT NOT NULL,
    "priority" TEXT NOT NULL,
    "estimatedSavings" DOUBLE PRECISION NOT NULL,
    "relatedResourceId" TEXT,
    "relatedExecutionId" UUID,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinOpsRecommendation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinOpsForecast" (
    "id" TEXT NOT NULL,
    "service" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "predictedCost" DOUBLE PRECISION NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinOpsForecast_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinOpsBudget" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "team" TEXT NOT NULL,
    "environment" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "limit" DOUBLE PRECISION NOT NULL,
    "current" DOUBLE PRECISION NOT NULL,
    "predictedEndOfMonth" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinOpsBudget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinOpsResourceInsight" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "service" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "environment" TEXT NOT NULL,
    "team" TEXT NOT NULL,
    "cost" DOUBLE PRECISION NOT NULL,
    "cpuUtilization" DOUBLE PRECISION NOT NULL,
    "memoryUtilization" DOUBLE PRECISION NOT NULL,
    "idlePercentage" DOUBLE PRECISION NOT NULL,
    "recommendation" TEXT,
    "relatedExecutionId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinOpsResourceInsight_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FinOpsCostRecord_date_idx" ON "FinOpsCostRecord"("date");

-- CreateIndex
CREATE INDEX "FinOpsCostRecord_service_date_idx" ON "FinOpsCostRecord"("service", "date");

-- CreateIndex
CREATE INDEX "FinOpsCostRecord_environment_date_idx" ON "FinOpsCostRecord"("environment", "date");

-- CreateIndex
CREATE INDEX "FinOpsCostRecord_team_date_idx" ON "FinOpsCostRecord"("team", "date");

-- CreateIndex
CREATE INDEX "FinOpsAnomaly_occurredAt_idx" ON "FinOpsAnomaly"("occurredAt");

-- CreateIndex
CREATE INDEX "FinOpsAnomaly_service_occurredAt_idx" ON "FinOpsAnomaly"("service", "occurredAt");

-- CreateIndex
CREATE INDEX "FinOpsAnomaly_severity_occurredAt_idx" ON "FinOpsAnomaly"("severity", "occurredAt");

-- CreateIndex
CREATE INDEX "FinOpsAnomaly_relatedExecutionId_idx" ON "FinOpsAnomaly"("relatedExecutionId");

-- CreateIndex
CREATE INDEX "FinOpsRecommendation_priority_idx" ON "FinOpsRecommendation"("priority");

-- CreateIndex
CREATE INDEX "FinOpsRecommendation_service_idx" ON "FinOpsRecommendation"("service");

-- CreateIndex
CREATE INDEX "FinOpsRecommendation_relatedExecutionId_idx" ON "FinOpsRecommendation"("relatedExecutionId");

-- CreateIndex
CREATE INDEX "FinOpsForecast_period_idx" ON "FinOpsForecast"("period");

-- CreateIndex
CREATE INDEX "FinOpsForecast_service_period_idx" ON "FinOpsForecast"("service", "period");

-- CreateIndex
CREATE INDEX "FinOpsBudget_period_idx" ON "FinOpsBudget"("period");

-- CreateIndex
CREATE INDEX "FinOpsBudget_team_period_idx" ON "FinOpsBudget"("team", "period");

-- CreateIndex
CREATE INDEX "FinOpsBudget_environment_period_idx" ON "FinOpsBudget"("environment", "period");

-- CreateIndex
CREATE INDEX "FinOpsResourceInsight_idlePercentage_idx" ON "FinOpsResourceInsight"("idlePercentage");

-- CreateIndex
CREATE INDEX "FinOpsResourceInsight_service_idx" ON "FinOpsResourceInsight"("service");

-- CreateIndex
CREATE INDEX "FinOpsResourceInsight_environment_idx" ON "FinOpsResourceInsight"("environment");

-- CreateIndex
CREATE INDEX "FinOpsResourceInsight_team_idx" ON "FinOpsResourceInsight"("team");

-- CreateIndex
CREATE INDEX "FinOpsResourceInsight_relatedExecutionId_idx" ON "FinOpsResourceInsight"("relatedExecutionId");

-- AddForeignKey
ALTER TABLE "FinOpsAnomaly" ADD CONSTRAINT "FinOpsAnomaly_relatedExecutionId_fkey" FOREIGN KEY ("relatedExecutionId") REFERENCES "WorkflowExecution"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinOpsRecommendation" ADD CONSTRAINT "FinOpsRecommendation_relatedExecutionId_fkey" FOREIGN KEY ("relatedExecutionId") REFERENCES "WorkflowExecution"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinOpsResourceInsight" ADD CONSTRAINT "FinOpsResourceInsight_relatedExecutionId_fkey" FOREIGN KEY ("relatedExecutionId") REFERENCES "WorkflowExecution"("id") ON DELETE SET NULL ON UPDATE CASCADE;
