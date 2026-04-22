"use client"

import { memo } from "react"
import { cn } from "@/lib/utils"
import { DIAMOND_INNER_BOX_SCALE } from "@/lib/workflow-graph/types"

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

export const DiamondNode = memo(function DiamondNode({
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
      className="relative flex items-center justify-center"
      style={{ width, height }}
      onMouseDown={onMouseDown}
      onClick={onClick}
    >
      <div
        className={cn(
          "rotate-45 rounded-md border-2 shadow-sm flex items-center justify-center transition-shadow",
          selected && "ring-2 ring-primary ring-offset-2 ring-offset-background",
          isArrowSource && "ring-2 ring-white ring-offset-2 ring-offset-background shadow-[0_0_0_1px_rgba(0,0,0,0.4)]",
          hovered && "ring-2 ring-amber-400/80",
          className
        )}
        style={{
          width: Math.min(width, height) * DIAMOND_INNER_BOX_SCALE,
          height: Math.min(width, height) * DIAMOND_INNER_BOX_SCALE,
          boxSizing: "border-box",
        }}
      >
        <div className="-rotate-45 p-2 w-[140%] max-w-[200px] flex flex-col items-center justify-center text-center">
          {children}
        </div>
      </div>
    </div>
  )
})
