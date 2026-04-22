import type { Node as RFNode } from "@xyflow/react"

export type NodeShape =
  | "rectangle"
  | "square"
  | "circle"
  | "diamond"
  | "cylinder"
  | "pill"
  | "hex"
  | "parallelogram"

export type HandleBase = "in-left" | "in-top" | "out-right" | "out-bottom"
// Allow packed multi-handle ids for better fan-in/fan-out rendering:
//   "out-right@0/4" => slot 0 of 4 along the right side.
export type HandleId = HandleBase | `${HandleBase}@${number}/${number}`

export const DEFAULT_NODE_WIDTH = 196
export const DEFAULT_NODE_HEIGHT = 96
export const UML_CLASS_NODE_WIDTH = 320
export const SNAP_GRID = 20

/** Inner square for diamond nodes as a fraction of min(w,h); must match `DiamondNode.tsx`. */
export const DIAMOND_INNER_BOX_SCALE = 0.85

/** Builder canvas node: extends React Flow node with shape geometry. */
export type WorkflowNode = RFNode & {
  shape?: NodeShape
  width?: number
  height?: number
}

export type UmlVisibility = "public" | "private" | "protected" | "package"

export type UmlAttribute = {
  name: string
  type?: string
  visibility?: UmlVisibility
}

export type UmlMethodParam = {
  name: string
  type?: string
}

export type UmlMethod = {
  name: string
  returnType?: string
  visibility?: UmlVisibility
  params?: UmlMethodParam[]
}

export type UmlClassData = {
  stereotype?: "interface" | "abstract" | "enum" | "entity" | "value-object" | "service" | "repository" | "table" | ""
  attributes?: UmlAttribute[]
  methods?: UmlMethod[]
  note?: string
  packageName?: string
}

export type UmlRelationType =
  | "association"
  | "aggregation"
  | "composition"
  | "generalization"
  | "dependency"
  | "realization"

export type UmlNavigability = "none" | "sourceToTarget" | "targetToSource"

export type UmlEdgeData = {
  relationType: UmlRelationType
  sourceMultiplicity?: string
  targetMultiplicity?: string
  navigable?: UmlNavigability
}

export function getEdgeUmlData(edge: { data?: unknown } | null | undefined): UmlEdgeData | null {
  const d = (edge as any)?.data
  const uml = d && typeof d === "object" ? (d as any).uml : null
  return uml && typeof uml === "object" ? (uml as UmlEdgeData) : null
}

export function getNodeUmlData(n: RFNode | WorkflowNode): UmlClassData | null {
  const uml = (n.data as any)?.uml
  return uml && typeof uml === "object" ? (uml as UmlClassData) : null
}

function estimateUmlClassNodeHeight(uml: UmlClassData | null): number {
  const attrs = Array.isArray(uml?.attributes) ? uml!.attributes.length : 0
  const methods = Array.isArray(uml?.methods) ? uml!.methods.length : 0
  const stereotypeRows = uml?.stereotype ? 1 : 0
  return Math.max(132, 72 + stereotypeRows * 18 + attrs * 20 + methods * 22)
}

export function getNodeWidth(n: WorkflowNode): number {
  if (getNodeUmlData(n)) return n.width ?? UML_CLASS_NODE_WIDTH
  return n.width ?? DEFAULT_NODE_WIDTH
}

export function getNodeHeight(n: WorkflowNode): number {
  if (getNodeUmlData(n)) return n.height ?? estimateUmlClassNodeHeight(getNodeUmlData(n))
  return n.height ?? DEFAULT_NODE_HEIGHT
}

export function normalizeWorkflowNode(n: RFNode): WorkflowNode {
  const w = (n as WorkflowNode).width ?? DEFAULT_NODE_WIDTH
  const h = (n as WorkflowNode).height ?? DEFAULT_NODE_HEIGHT
  const shape = (n as WorkflowNode).shape ?? "rectangle"
  return { ...n, width: w, height: h, shape }
}
