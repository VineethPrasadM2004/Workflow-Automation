"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

const items = [
  { href: "/finops", label: "Dashboard" },
  { href: "/finops/explorer", label: "Cost Explorer" },
  { href: "/finops/anomalies", label: "Anomalies & Alerts" },
  { href: "/finops/recommendations", label: "Recommendations" },
  { href: "/finops/forecast", label: "Forecasting" },
  { href: "/finops/resources", label: "Resource Insights" },
  { href: "/finops/budgets", label: "Budgets" },
]

export function FinOpsSubnav() {
  const pathname = usePathname()

  return (
    <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1">
      {items.map((it) => {
        const active = pathname === it.href || (it.href !== "/finops" && pathname.startsWith(it.href))
        return (
          <Button
            key={it.href}
            asChild
            variant={active ? "secondary" : "ghost"}
            size="sm"
            className={cn("shrink-0", active && "font-semibold")}
          >
            <Link href={it.href}>{it.label}</Link>
          </Button>
        )
      })}
    </div>
  )
}

