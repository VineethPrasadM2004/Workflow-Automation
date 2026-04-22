import { cn } from "@/lib/utils"

type Status = "success" | "failed" | "running" | "pending" | "queued" | "retrying" | "active" | "draft" | "paused" | "published" | "archived" | "deprecated"

const statusConfig: Record<Status, { label: string; className: string }> = {
  success: {
    label: "Success",
    className: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
  },
  failed: {
    label: "Failed",
    className: "bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/20",
  },
  running: {
    label: "Running",
    className: "bg-blue-500/15 text-blue-600 dark:text-blue-400 border-blue-500/20",
  },
  pending: {
    label: "Pending",
    className: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/20",
  },
  queued: {
    label: "Queued",
    className: "bg-slate-500/15 text-slate-600 dark:text-slate-400 border-slate-500/20",
  },
  retrying: {
    label: "Retrying",
    className: "bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/20",
  },
  active: {
    label: "Active",
    className: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
  },
  draft: {
    label: "Draft",
    className: "bg-slate-500/15 text-slate-600 dark:text-slate-400 border-slate-500/20",
  },
  paused: {
    label: "Paused",
    className: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/20",
  },
  published: {
    label: "Published",
    className: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
  },
  archived: {
    label: "Archived",
    className: "bg-slate-500/15 text-slate-600 dark:text-slate-400 border-slate-500/20",
  },
  deprecated: {
    label: "Deprecated",
    className: "bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/20",
  },
}

interface StatusBadgeProps {
  status: Status
  className?: string
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const config = statusConfig[status]
  
  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium border",
        config.className,
        className
      )}
    >
      {status === "running" && (
        <span className="w-1.5 h-1.5 rounded-full bg-current mr-1.5 animate-pulse" />
      )}
      {config.label}
    </span>
  )
}
