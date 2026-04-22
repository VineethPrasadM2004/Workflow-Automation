"use client"

import { useMemo, useState } from "react"
import { Box, Cloud, Database, Shield, Activity, Network, Server } from "lucide-react"
import { cn } from "@/lib/utils"
import { getTechIconUrl, getTechLettermark, type TechIconConfig } from "@/lib/tech-icons"

export function TechIcon({
  cfg,
  className,
  size = 16,
  fallbackKind = "generic",
  variant = "plain",
}: {
  cfg: TechIconConfig
  className?: string
  size?: number
  fallbackKind?: "generic" | "cloud" | "data" | "security" | "observability" | "devops" | "app"
  variant?: "plain" | "card"
}) {
  const [failed, setFailed] = useState(false)
  const url = useMemo(() => (failed ? null : getTechIconUrl(cfg)), [cfg, failed])
  const letter = useMemo(() => getTechLettermark(cfg), [cfg])

  if (!url) {
    const Icon =
      fallbackKind === "cloud"
        ? Cloud
        : fallbackKind === "data"
          ? Database
          : fallbackKind === "security"
            ? Shield
            : fallbackKind === "observability"
              ? Activity
              : fallbackKind === "devops"
                ? Network
                : fallbackKind === "app"
                  ? Server
                  : Box
    return (
      <div
        className={cn(
          "relative inline-flex items-center justify-center text-foreground/80",
          variant === "card" && "rounded-md border border-border bg-background shadow-sm",
          className
        )}
        style={{ width: size, height: size, padding: variant === "card" ? 6 : 0 }}
        aria-hidden
      >
        <Icon className={cn("opacity-80", variant === "card" ? "h-[18px] w-[18px]" : "h-[12px] w-[12px]")} />
        {variant === "card" ? (
          <span className="absolute -bottom-1 -right-1 rounded border border-border bg-background px-0.5 text-[8px] font-semibold leading-none text-foreground/70">
            {letter}
          </span>
        ) : null}
      </div>
    )
  }

  const img = (
    <img
      src={url}
      width={size}
      height={size}
      alt=""
      className={cn("block", "dark:invert")}
      onError={() => setFailed(true)}
    />
  )

  if (variant !== "card") return <span className={className}>{img}</span>

  return (
    <span
      className={cn(
        "inline-flex items-center justify-center rounded-md border border-border bg-background shadow-sm",
        className
      )}
      style={{ width: size, height: size, padding: 6 }}
    >
      {img}
    </span>
  )
}

