"use client"

import { memo } from "react"
import { cn } from "@/lib/utils"

type Props = {
  width: number
  height: number
  selected: boolean
  isArrowSource: boolean
  hovered: boolean
  onMouseDown: (e: React.MouseEvent<HTMLDivElement>) => void
  onClick: (e: React.MouseEvent<HTMLDivElement>) => void
  children: React.ReactNode
  className?: string
}

export const CylinderNode = memo(function CylinderNode({
  width,
  height,
  selected,
  isArrowSource,
  hovered,
  onMouseDown,
  onClick,
  children,
  className,
}: Props) {
  return (
    <div
      className={cn(
        "relative rounded-xl border-2 shadow-sm overflow-hidden transition-shadow",
        selected && "ring-2 ring-primary",
        isArrowSource && "ring-2 ring-white ring-offset-2 ring-offset-background shadow-[0_0_0_1px_rgba(0,0,0,0.4)]",
        hovered && "ring-2 ring-amber-400/80",
        className
      )}
      style={{ width, height, boxSizing: "border-box" }}
      onMouseDown={onMouseDown}
      onClick={onClick}
    >
      <svg className="absolute inset-0 w-full h-full pointer-events-none text-muted-foreground/25" aria-hidden>
        <ellipse cx="50%" cy="14%" rx="42%" ry="9%" fill="currentColor" />
        <rect x="8%" y="14%" width="84%" height="58%" fill="currentColor" opacity={0.35} />
        <ellipse cx="50%" cy="72%" rx="42%" ry="9%" fill="currentColor" />
      </svg>
      <div className="relative z-[1] p-3 flex flex-col justify-center h-full">{children}</div>
    </div>
  )
})
