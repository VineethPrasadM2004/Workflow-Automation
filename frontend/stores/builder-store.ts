import { create } from "zustand"
import type { Node, Edge } from "@xyflow/react"

export type WorkflowStatus = "draft" | "published" | "archived" | "deprecated"

export type DiagramType =
  | "architecture_system"
  | "class_uml"
  | "domain_class_diagram"
  | "database_schema"

export function normalizeDiagramType(value: unknown): DiagramType {
  const v = typeof value === "string" ? value.trim().toLowerCase() : ""
  if (v === "class_uml") return "class_uml"
  if (v === "domain_class_diagram") return "domain_class_diagram"
  if (v === "database_schema") return "database_schema"
  return "architecture_system"
}

export function isUmlLikeDiagramType(dt: unknown): boolean {
  const v = typeof dt === "string" ? dt.trim().toLowerCase() : ""
  return v === "class_uml" || v === "domain_class_diagram" || v === "database_schema"
}

export function diagramTypeShortLabel(dt: DiagramType | string | undefined): string {
  const n = normalizeDiagramType(dt)
  if (n === "architecture_system") return "Architecture diagram"
  if (n === "class_uml") return "Class diagram (full UML)"
  if (n === "domain_class_diagram") return "Domain class diagram"
  if (n === "database_schema") return "Database schema"
  return "Architecture diagram"
}

export interface ValidationIssue {
  code: string
  message: string
  nodeId?: string
}

export interface WorkflowMetadata {
  id?: string
  key: string
  name: string
  description?: string
  category?: string
  tags: string[]
  diagramType: DiagramType
  status: WorkflowStatus
  version?: number
  publishedVersion?: number
  updatedAt?: string
  updatedBy?: string
}

const MAX_HISTORY = 50

interface HistorySnapshot {
  nodes: Node[]
  edges: Edge[]
}

interface BuilderState {
  workflow: WorkflowMetadata | null
  nodes: Node[]
  edges: Edge[]
  selectedNodeId: string | null
  selectedEdgeId: string | null
  aiOverview: string | null
  hasUnsavedChanges: boolean
  lastSavedAt: string | null
  validation: {
    valid: boolean
    errors: ValidationIssue[]
    warnings: ValidationIssue[]
  } | null
  validationDrawerOpen: boolean

  // UI: node library visibility (desktop)
  showNodeLibrary: boolean
  setShowNodeLibrary: (v: boolean) => void

  // Undo/redo
  history: HistorySnapshot[]
  historyIndex: number
  undo: () => void
  redo: () => void
  pushHistory: (newNodes?: Node[], newEdges?: Edge[]) => void

  // Copy/paste
  clipboard: { nodes: Node[]; edges: Edge[] } | null
  copy: () => void
  paste: (position?: { x: number; y: number }) => void
  canPaste: () => boolean

  setWorkflow: (w: WorkflowMetadata | null) => void
  setNodes: (nodes: Node[] | ((prev: Node[]) => Node[])) => void
  setEdges: (edges: Edge[] | ((prev: Edge[]) => Edge[])) => void
  setSelectedNodeId: (id: string | null) => void
  setSelectedEdgeId: (id: string | null) => void
  setAiOverview: (v: string | null) => void
  setHasUnsavedChanges: (v: boolean) => void
  setLastSavedAt: (v: string | null) => void
  setValidation: (v: BuilderState["validation"]) => void
  setValidationDrawerOpen: (v: boolean) => void

  markUnsaved: () => void
  markSaved: () => void
  requestCenterCanvas: () => void
  canvasCenterNonce: number

  // UML tools
  umlRelationTool: "association" | "aggregation" | "composition" | "generalization" | "dependency" | "realization"
  setUmlRelationTool: (v: BuilderState["umlRelationTool"]) => void
  reset: () => void
}

const defaultMetadata: WorkflowMetadata = {
  key: `workflow-${Date.now()}`,
  name: "Untitled Workflow",
  description: "",
  category: "",
  tags: [],
  diagramType: "architecture_system",
  status: "draft",
  version: 1,
  publishedVersion: 0,
}

const initialState = {
  workflow: null,
  nodes: [] as Node[],
  edges: [] as Edge[],
  selectedNodeId: null,
  selectedEdgeId: null,
  aiOverview: null as string | null,
  hasUnsavedChanges: false,
  lastSavedAt: null,
  validation: null,
  validationDrawerOpen: false,
  showNodeLibrary: false,
  history: [] as HistorySnapshot[],
  historyIndex: -1,
  clipboard: null as { nodes: Node[]; edges: Edge[] } | null,
  canvasCenterNonce: 0,
  umlRelationTool: "association" as const,
}

export const useBuilderStore = create<BuilderState>((set, get) => ({
  ...initialState,

  undo: () => {
    const { history, historyIndex } = get()
    if (historyIndex <= 0) return
    const prev = history[historyIndex - 1]
    set({
      nodes: prev.nodes,
      edges: prev.edges,
      historyIndex: historyIndex - 1,
      hasUnsavedChanges: true,
    })
  },

  redo: () => {
    const { history, historyIndex } = get()
    if (historyIndex < 0 || historyIndex >= history.length - 1) return
    const next = history[historyIndex + 1]
    set({
      nodes: next.nodes,
      edges: next.edges,
      historyIndex: historyIndex + 1,
      hasUnsavedChanges: true,
    })
  },

  pushHistory: (newNodes?, newEdges?) => {
    const { nodes, edges, history, historyIndex } = get()
    const snapshot: HistorySnapshot = {
      nodes: JSON.parse(JSON.stringify(newNodes ?? nodes)),
      edges: JSON.parse(JSON.stringify(newEdges ?? edges)),
    }
    let newHistory = history.slice(0, historyIndex + 1)
    if (newHistory.length === 0) {
      newHistory = [
        { nodes: JSON.parse(JSON.stringify(nodes)), edges: JSON.parse(JSON.stringify(edges)) },
      ]
    }
    newHistory.push(snapshot)
    if (newHistory.length > MAX_HISTORY) newHistory.shift()
    set({ history: newHistory, historyIndex: newHistory.length - 1 })
  },

  copy: () => {
    const { nodes, edges, selectedNodeId } = get()
    const ids = selectedNodeId ? [selectedNodeId] : []
    const selectedNodes = ids.length ? nodes.filter((n) => ids.includes(n.id)) : nodes
    if (selectedNodes.length === 0) return
    const selIds = new Set(selectedNodes.map((n) => n.id))
    const selectedEdges = edges.filter((e) => selIds.has(e.source) && selIds.has(e.target))
    set({
      clipboard: {
        nodes: JSON.parse(JSON.stringify(selectedNodes)),
        edges: JSON.parse(JSON.stringify(selectedEdges)),
      },
    })
  },

  paste: (position) => {
    const { clipboard, nodes, edges, setNodes, setEdges } = get()
    if (!clipboard?.nodes.length) return
    const idMap = new Map<string, string>()
    const newNodes: Node[] = clipboard.nodes.map((n) => {
      const newId = `node-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
      idMap.set(n.id, newId)
      return {
        ...JSON.parse(JSON.stringify(n)),
        id: newId,
        position: position
          ? { x: position.x + (n.position?.x ?? 0), y: position.y + (n.position?.y ?? 0) }
          : { x: (n.position?.x ?? 0) + 20, y: (n.position?.y ?? 0) + 20 },
      }
    })
    const newEdges = clipboard.edges
      .filter((e) => idMap.has(e.source) && idMap.has(e.target))
      .map((e) => ({
        ...JSON.parse(JSON.stringify(e)),
        id: `edge-${Date.now()}-${e.source}-${e.target}`,
        source: idMap.get(e.source)!,
        target: idMap.get(e.target)!,
      }))
    setNodes((prev) => [...prev, ...newNodes])
    setEdges((prev) => [...prev, ...newEdges])
  },

  canPaste: () => {
    const { clipboard } = get()
    return !!(clipboard?.nodes?.length)
  },

  setWorkflow: (w) => set({ workflow: w }),
  setNodes: (nodesOrFn) =>
    set((s) => ({
      nodes: typeof nodesOrFn === "function" ? nodesOrFn(s.nodes) : nodesOrFn,
      hasUnsavedChanges: true,
    })),
  setEdges: (edgesOrFn) =>
    set((s) => ({
      edges: typeof edgesOrFn === "function" ? edgesOrFn(s.edges) : edgesOrFn,
      hasUnsavedChanges: true,
    })),
  setSelectedNodeId: (id) => set({ selectedNodeId: id }),
  setSelectedEdgeId: (id) => set({ selectedEdgeId: id }),
  setAiOverview: (v) => set({ aiOverview: v, hasUnsavedChanges: true }),
  setHasUnsavedChanges: (v) => set({ hasUnsavedChanges: v }),
  setLastSavedAt: (v) => set({ lastSavedAt: v }),
  setValidation: (v) => set({ validation: v }),
  setValidationDrawerOpen: (v) => set({ validationDrawerOpen: v }),
  setShowNodeLibrary: (v) => set({ showNodeLibrary: v }),

  markUnsaved: () => set({ hasUnsavedChanges: true }),
  markSaved: () => set({ hasUnsavedChanges: false, lastSavedAt: new Date().toISOString() }),
  requestCenterCanvas: () => set((s) => ({ canvasCenterNonce: (s.canvasCenterNonce ?? 0) + 1 })),
  setUmlRelationTool: (v) => set({ umlRelationTool: v }),
  reset: () =>
    set({
      ...initialState,
      workflow: { ...defaultMetadata },
      nodes: [],
      edges: [],
      aiOverview: null,
    }),
}))
