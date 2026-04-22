"use client"

import { StatCard } from "@/components/stat-card"
import { StatusBadge } from "@/components/status-badge"
import { useApiHealth } from "@/hooks/use-api-health"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import {
  GitBranch,
  PlayCircle,
  XCircle,
  CheckCircle,
  AlertTriangle,
  DollarSign,
  TrendingUp,
  Lightbulb,
  ArrowRight,
  Clock,
} from "lucide-react"
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts"

const recentExecutions = [
  { id: "exec-001", workflow: "Cost Anomaly Detection", status: "success" as const, duration: "2.3s", time: "2 min ago" },
  { id: "exec-002", workflow: "Idle Resource Cleanup", status: "running" as const, duration: "45s", time: "5 min ago" },
  { id: "exec-003", workflow: "Budget Alert Workflow", status: "failed" as const, duration: "1.2s", time: "12 min ago" },
  { id: "exec-004", workflow: "Daily Cost Report", status: "success" as const, duration: "5.1s", time: "1 hour ago" },
  { id: "exec-005", workflow: "Resource Optimization", status: "success" as const, duration: "3.8s", time: "2 hours ago" },
]

const alerts = [
  { id: 1, title: "High cost anomaly detected", severity: "high", time: "5 min ago" },
  { id: 2, title: "Budget threshold exceeded", severity: "medium", time: "1 hour ago" },
  { id: 3, title: "Idle resources found", severity: "low", time: "3 hours ago" },
]

const spendingData = [
  { month: "Jan", cost: 9800 },
  { month: "Feb", cost: 10200 },
  { month: "Mar", cost: 9500 },
  { month: "Apr", cost: 10800 },
  { month: "May", cost: 11200 },
  { month: "Jun", cost: 10500 },
]

export default function DashboardPage() {
  const health = useApiHealth()

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-muted-foreground">Workflow automation and FinOps insights</p>
        </div>
        <div className="flex items-center gap-3">
          <StatusBadge status={health?.data?.status === "ok" ? "success" : "pending"}>
            API {health?.data?.status === "ok" ? "Healthy" : "Unknown"}
          </StatusBadge>
          <Button>
            <GitBranch className="mr-2 h-4 w-4" />
            Create Workflow
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Active Workflows" value="12" icon={GitBranch} />
        <StatCard title="Executions Today" value="847" icon={PlayCircle} />
        <StatCard title="Failed Executions" value="23" icon={XCircle} />
        <StatCard title="Cost Savings" value="$12.4K" icon={DollarSign} />
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Cloud Spending Trend</CardTitle>
            <CardDescription>Monthly spend across all services</CardDescription>
          </CardHeader>
          <CardContent className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={spendingData}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis dataKey="month" className="text-xs" />
                <YAxis className="text-xs" />
                <Tooltip />
                <Area type="monotone" dataKey="cost" stroke="hsl(var(--primary))" fill="hsl(var(--primary))" fillOpacity={0.2} />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent Executions</CardTitle>
            <CardDescription>Latest workflow runs</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {recentExecutions.map((execution) => (
                <div key={execution.id} className="flex items-center justify-between">
                  <div className="space-y-1">
                    <p className="text-sm font-medium leading-none">{execution.workflow}</p>
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Clock className="h-3 w-3" />
                      {execution.time} • {execution.duration}
                    </div>
                  </div>
                  <StatusBadge status={execution.status}>
                    {execution.status === "success" ? (
                      <CheckCircle className="mr-1 h-3 w-3" />
                    ) : execution.status === "running" ? (
                      <PlayCircle className="mr-1 h-3 w-3" />
                    ) : (
                      <XCircle className="mr-1 h-3 w-3" />
                    )}
                    {execution.status}
                  </StatusBadge>
                </div>
              ))}
              <Button variant="outline" className="w-full">
                View All Executions
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Alerts & Anomalies</CardTitle>
            <CardDescription>Items requiring attention</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {alerts.map((alert) => (
                <div key={alert.id} className="flex items-start gap-3">
                  {alert.severity === "high" ? (
                    <AlertTriangle className="h-5 w-5 text-destructive mt-0.5" />
                  ) : alert.severity === "medium" ? (
                    <TrendingUp className="h-5 w-5 text-yellow-500 mt-0.5" />
                  ) : (
                    <Lightbulb className="h-5 w-5 text-blue-500 mt-0.5" />
                  )}
                  <div className="flex-1 space-y-1">
                    <p className="text-sm font-medium leading-none">{alert.title}</p>
                    <p className="text-sm text-muted-foreground">{alert.time}</p>
                  </div>
                  <StatusBadge status={alert.severity === "high" ? "failed" : alert.severity === "medium" ? "pending" : "success"}>
                    {alert.severity}
                  </StatusBadge>
                </div>
              ))}
              <Button variant="outline" className="w-full">
                View All Alerts
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>AI Recommendations</CardTitle>
            <CardDescription>Optimization opportunities</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="rounded-lg border p-4">
                <div className="flex items-start gap-3">
                  <Lightbulb className="h-5 w-5 text-yellow-500 mt-0.5" />
                  <div className="flex-1 space-y-1">
                    <p className="text-sm font-medium">Terminate idle EC2 instances</p>
                    <p className="text-sm text-muted-foreground">Potential savings: $1,240/month</p>
                  </div>
                </div>
              </div>
              <div className="rounded-lg border p-4">
                <div className="flex items-start gap-3">
                  <TrendingUp className="h-5 w-5 text-blue-500 mt-0.5" />
                  <div className="flex-1 space-y-1">
                    <p className="text-sm font-medium">Optimize RDS storage allocation</p>
                    <p className="text-sm text-muted-foreground">Potential savings: $680/month</p>
                  </div>
                </div>
              </div>
              <Button variant="outline" className="w-full">
                View All Recommendations
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

