"use client"

import { memo } from "react"
import type { WorkflowNode } from "@/lib/workflow-graph/types"
import { getNodeHeight, getNodeWidth } from "@/lib/workflow-graph/types"
import { RectNode } from "./RectNode"
import { SquareNode } from "./SquareNode"
import { CircleNode } from "./CircleNode"
import { DiamondNode } from "./DiamondNode"
import { CylinderNode } from "./CylinderNode"
import { PillNode } from "./PillNode"
import { HexNode } from "./HexNode"
import { ParallelogramNode } from "./ParallelogramNode"

export type NodeChromeProps = {
  node: WorkflowNode
  selected: boolean
  isArrowSource: boolean
  hovered: boolean
  onMouseDown: (e: React.MouseEvent<HTMLDivElement>) => void
  onClick: (e: React.MouseEvent<HTMLDivElement>) => void
  children: React.ReactNode
  className?: string
}

function pickShape(shape: WorkflowNode["shape"]) {
  switch (shape) {
    case "square":
      return SquareNode
    case "circle":
      return CircleNode
    case "diamond":
      return DiamondNode
    case "cylinder":
      return CylinderNode
    case "pill":
      return PillNode
    case "hex":
      return HexNode
    case "parallelogram":
      return ParallelogramNode
    case "rectangle":
    default:
      return RectNode
  }
}

export const WorkflowNodeShape = memo(function WorkflowNodeShape(props: NodeChromeProps) {
  const { node, ...rest } = props
  const w = getNodeWidth(node)
  const h = getNodeHeight(node)
  const Shape = pickShape(node.shape)
  return <Shape {...rest} width={w} height={h} />
})
