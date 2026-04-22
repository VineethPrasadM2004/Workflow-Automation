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

export const CircleNode = memo(function CircleNode({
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
  const d = Math.min(width, height)
  return (
    <div
      className="relative flex items-center justify-center"
      style={{ width, height }}
      onMouseDown={onMouseDown}
      onClick={onClick}
    >
      <div
        className={cn(
          "rounded-full border-2 shadow-sm p-3 flex flex-col items-center justify-center text-center overflow-hidden transition-shadow",
          selected && "ring-2 ring-primary",
          isArrowSource && "ring-2 ring-white ring-offset-2 ring-offset-background shadow-[0_0_0_1px_rgba(0,0,0,0.4)]",
          hovered && "ring-2 ring-amber-400/80",
          className
        )}
        style={{ width: d, height: d, boxSizing: "border-box" }}
      >
        {children}
      </div>
    </div>
  )
})
