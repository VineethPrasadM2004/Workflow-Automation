/**
 * Shape registry — extend with new shapes by adding geometry in handles.ts + a component in components/workflow/nodes/.
 */
import type { NodeShape } from "./types"
import { getHandlePositionForShape } from "./geometry/handles"
import type { HandleId } from "./types"
import type { WorkflowNode } from "./types"

export const shapeRegistry = {
  rectangle: {
    getHandlePosition: (node: WorkflowNode, handle: HandleId) =>
      getHandlePositionForShape(node, handle),
  },
  square: {
    getHandlePosition: (node: WorkflowNode, handle: HandleId) =>
      getHandlePositionForShape(node, handle),
  },
  circle: {
    getHandlePosition: (node: WorkflowNode, handle: HandleId) =>
      getHandlePositionForShape(node, handle),
  },
  diamond: {
    getHandlePosition: (node: WorkflowNode, handle: HandleId) =>
      getHandlePositionForShape(node, handle),
  },
  cylinder: {
    getHandlePosition: (node: WorkflowNode, handle: HandleId) =>
      getHandlePositionForShape(node, handle),
  },
} as const satisfies Record<
  NodeShape,
  { getHandlePosition: (node: WorkflowNode, handle: HandleId) => { x: number; y: number } }
>

export function getHandlePosition(node: WorkflowNode, handle: HandleId): { x: number; y: number } {
  const shape = (node.shape ?? "rectangle") as NodeShape
  const def = shapeRegistry[shape] ?? shapeRegistry.rectangle
  return def.getHandlePosition(node, handle)
}
