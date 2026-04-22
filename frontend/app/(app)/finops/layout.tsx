import type { Metadata } from "next"
import { FinOpsSubnav } from "@/components/finops/finops-subnav"
import { FinOpsDateRangePicker } from "@/components/finops/finops-date-range-picker"

export const metadata: Metadata = {
  title: "FinOps",
}

export default function FinOpsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">FinOps</h1>
            <p className="text-muted-foreground">Cloud cost optimization and financial operations insights</p>
          </div>
          <FinOpsDateRangePicker className="sm:justify-end" />
        </div>
        <FinOpsSubnav />
      </div>
      {children}
    </div>
  )
}

