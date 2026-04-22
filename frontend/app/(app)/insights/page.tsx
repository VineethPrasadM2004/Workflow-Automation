"use client"

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  AlertTriangle,
  TrendingUp,
  Lightbulb,
  Cpu,
  ArrowRight,
  CheckCircle,
  Clock,
  DollarSign,
  Activity,
  Zap,
} from "lucide-react"

const costAnomalies = [
  {
    id: 1,
    title: "Unexpected EC2 cost spike",
    description:
      "EC2 costs increased by 47% compared to the 30-day average. Primary driver: Launch of 8 new c5.2xlarge instances in us-west-2.",
    detectedAt: "Mar 23, 2026 09:15",
    impact: "+$1,240/mo",
    severity: "high",
    aiExplanation:
      "Analysis indicates these instances were launched for a new batch processing workload. Consider using Spot instances for cost savings if workload is fault-tolerant.",
    status: "open",
  },
  {
    id: 2,
    title: "RDS storage growth anomaly",
    description:
      "RDS storage consumption growing 3x faster than historical trend. Database size increased from 450GB to 680GB in 7 days.",
    detectedAt: "Mar 22, 2026 14:30",
    impact: "+$180/mo",
    severity: "medium",
    aiExplanation:
      "Rapid growth suggests potential logging overflow or data retention issue. Recommend reviewing table sizes and implementing data lifecycle policies.",
    status: "investigating",
  },
]

const aiInsights = [
  {
    id: 1,
    title: "Idle Resource Optimization",
    description:
      "17 EC2 instances show <5% utilization for the past 14 days. Recommended action: Terminate or downsize instances.",
    savings: "$3,420/mo",
    confidence: 92,
    action: "Review Instances",
  },
  {
    id: 2,
    title: "Reserved Instance Opportunity",
    description:
      "Based on usage patterns, purchasing Reserved Instances for RDS could reduce costs by 32% for consistent workloads.",
    savings: "$1,850/mo",
    confidence: 87,
    action: "View Recommendations",
  },
]

const workflowInsights = [
  {
    id: 1,
    workflow: "Cost Anomaly Detection",
    metric: "Detection Accuracy",
    value: "94.2%",
    trend: "+2.1%",
    status: "excellent",
  },
  {
    id: 2,
    workflow: "Idle Resource Cleanup",
    metric: "Resources Optimized",
    value: "156",
    trend: "+18",
    status: "good",
  },
]

export default function InsightsPage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">AI Insights</h1>
          <p className="text-muted-foreground">Deep analysis and recommendations powered by AI</p>
        </div>
        <Button>
          <Zap className="mr-2 h-4 w-4" />
          Generate New Insights
        </Button>
      </div>

      <Tabs defaultValue="anomalies" className="space-y-4">
        <TabsList>
          <TabsTrigger value="anomalies">Anomalies</TabsTrigger>
          <TabsTrigger value="recommendations">Recommendations</TabsTrigger>
          <TabsTrigger value="workflows">Workflow Analytics</TabsTrigger>
        </TabsList>

        <TabsContent value="anomalies" className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            {costAnomalies.map((anomaly) => (
              <Card key={anomaly.id}>
                <CardHeader>
                  <div className="flex items-start justify-between">
                    <div className="space-y-1">
                      <CardTitle className="text-lg">{anomaly.title}</CardTitle>
                      <CardDescription>{anomaly.detectedAt}</CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-1 rounded-full text-xs font-medium ${
                          anomaly.severity === "high"
                            ? "bg-destructive/10 text-destructive"
                            : "bg-yellow-500/10 text-yellow-600"
                        }`}
                      >
                        {anomaly.severity}
                      </span>
                      <span className="text-sm font-medium text-destructive">{anomaly.impact}</span>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p className="text-sm text-muted-foreground">{anomaly.description}</p>

                  <div className="rounded-lg bg-muted/50 p-3">
                    <div className="flex items-start gap-2">
                      <Cpu className="h-4 w-4 text-primary mt-0.5" />
                      <div className="space-y-1">
                        <p className="text-sm font-medium">AI Analysis</p>
                        <p className="text-sm text-muted-foreground">{anomaly.aiExplanation}</p>
                      </div>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <Button size="sm" className="flex-1">
                      Investigate
                    </Button>
                    <Button size="sm" variant="outline" className="flex-1">
                      Dismiss
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="recommendations" className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            {aiInsights.map((insight) => (
              <Card key={insight.id}>
                <CardHeader>
                  <div className="flex items-start justify-between">
                    <div className="space-y-1">
                      <CardTitle className="text-lg">{insight.title}</CardTitle>
                      <CardDescription>Confidence: {insight.confidence}%</CardDescription>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-medium text-green-600">Potential Savings</p>
                      <p className="text-lg font-semibold text-green-600">{insight.savings}</p>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p className="text-sm text-muted-foreground">{insight.description}</p>

                  <Button className="w-full">
                    {insight.action}
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="workflows" className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            {workflowInsights.map((workflow) => (
              <Card key={workflow.id}>
                <CardHeader>
                  <CardTitle className="text-lg">{workflow.workflow}</CardTitle>
                  <CardDescription>{workflow.metric}</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="flex items-end justify-between">
                    <div>
                      <p className="text-3xl font-bold">{workflow.value}</p>
                      <p className="text-sm text-green-600">{workflow.trend} vs last week</p>
                    </div>
                    <div className="flex items-center gap-1">
                      {workflow.status === "excellent" ? (
                        <CheckCircle className="h-5 w-5 text-green-600" />
                      ) : (
                        <Activity className="h-5 w-5 text-blue-600" />
                      )}
                      <span className="text-sm font-medium capitalize">{workflow.status}</span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}

