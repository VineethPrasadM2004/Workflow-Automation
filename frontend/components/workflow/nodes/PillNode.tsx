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

export const PillNode = memo(function PillNode({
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
        "relative rounded-full border-2 shadow-sm p-3 transition-shadow",
        selected && "ring-2 ring-primary",
        isArrowSource && "ring-2 ring-white ring-offset-2 ring-offset-background shadow-[0_0_0_1px_rgba(0,0,0,0.4)]",
        hovered && "ring-2 ring-amber-400/80",
        className
      )}
      style={{ width, height, boxSizing: "border-box" }}
      onMouseDown={onMouseDown}
      onClick={onClick}
    >
      {children}
    </div>
  )
})

