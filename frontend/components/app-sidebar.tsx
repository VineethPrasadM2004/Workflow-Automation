"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  LayoutDashboard,
  GitBranch,
  Workflow,
  PlayCircle,
  DollarSign,
  Lightbulb,
  Settings,
  ChevronLeft,
  ChevronRight,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { useState } from "react"
import { useMe } from "@/hooks/use-me"

const navItems = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/workflows", label: "Workflows", icon: GitBranch },
  { href: "/builder", label: "Builder", icon: Workflow },
  { href: "/executions", label: "Executions", icon: PlayCircle },
  { href: "/finops", label: "FinOps", icon: DollarSign },
  { href: "/insights", label: "Insights", icon: Lightbulb },
  { href: "/settings", label: "Settings", icon: Settings },
]

interface AppSidebarProps {
  className?: string
  onNavigate?: () => void
  showCollapse?: boolean
}

export function AppSidebar({ className, onNavigate, showCollapse = true }: AppSidebarProps) {
  const pathname = usePathname()
  const [collapsed, setCollapsed] = useState(false)
  const { data } = useMe()
  const role = data?.user?.role ?? null

  const allowed = (href: string) => {
    if (!role) return href === "/settings"
    if (role === "admin") return true
    if (role === "engineer") return ["/", "/workflows", "/builder", "/executions", "/settings"].includes(href)
    if (role === "finops_analyst") return ["/finops", "/insights", "/settings"].includes(href)
    return href === "/settings"
  }

  return (
    <aside
      className={cn(
        "flex flex-col h-screen bg-sidebar border-r border-sidebar-border transition-all duration-300",
        collapsed ? "w-16" : "w-60",
        className
      )}
    >
      <div className="flex items-center h-14 px-4 border-b border-sidebar-border">
        {!collapsed && (
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-foreground flex items-center justify-center">
              <Workflow className="w-5 h-5 text-background" />
            </div>
            <span className="font-semibold text-sidebar-foreground">FlowOps</span>
          </div>
        )}
        {collapsed && (
          <div className="w-8 h-8 rounded-lg bg-foreground flex items-center justify-center mx-auto">
            <Workflow className="w-5 h-5 text-background" />
          </div>
        )}
      </div>
      
      <nav className="flex-1 p-2 space-y-1">
        {navItems.filter((i) => allowed(i.href)).map((item) => {
          const isActive = pathname === item.href || 
            (item.href !== "/" && pathname.startsWith(item.href))
          
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => onNavigate?.()}
              className={cn(
                "flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors",
                isActive
                  ? "bg-sidebar-accent text-sidebar-accent-foreground"
                  : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                collapsed && "justify-center px-2"
              )}
            >
              <item.icon className="w-5 h-5 shrink-0" />
              {!collapsed && <span>{item.label}</span>}
            </Link>
          )
        })}
      </nav>

      {showCollapse && (
        <div className="p-2 border-t border-sidebar-border">
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-center"
            onClick={() => setCollapsed(!collapsed)}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </Button>
        </div>
      )}
    </aside>
  )
}
