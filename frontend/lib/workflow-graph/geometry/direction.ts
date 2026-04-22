import type { HandleId } from "../types"
import type { WorkflowNode } from "../types"
import { getNodeCenter } from "./handles"

/**
 * Direction logic (unchanged): vector from source center → target center,
 * map atan2 to side; target uses (-dx,-dy).
 */
export function pickHandlesBetweenNodes(source: WorkflowNode, target: WorkflowNode): {
  sourceHandle: HandleId
  targetHandle: HandleId
} {
  const sc = getNodeCenter(source)
  const tc = getNodeCenter(target)
  const dx = tc.x - sc.x
  const dy = tc.y - sc.y

  const sideFromVector = (vx: number, vy: number): HandleId => {
    const angle = Math.atan2(vy, vx)
    if (angle >= -Math.PI / 4 && angle < Math.PI / 4) return "out-right"
    if (angle >= Math.PI / 4 && angle < (3 * Math.PI) / 4) return "out-bottom"
    if (angle >= (3 * Math.PI) / 4 || angle < (-3 * Math.PI) / 4) return "in-left"
    return "in-top"
  }

  return {
    sourceHandle: sideFromVector(dx, dy),
    targetHandle: sideFromVector(-dx, -dy),
  }
}
