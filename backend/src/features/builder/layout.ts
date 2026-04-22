export type BuilderAiNodeDraft = {
  nodeKindId: string
  label: string
  description?: string
  shape?: "rectangle" | "square" | "circle" | "diamond" | "cylinder" | string
  // Optional arbitrary config that the frontend can merge into node.data.config
  config?: Record<string, unknown>
  // UML class node metadata (used when diagramType=class_uml)
  uml?: Record<string, unknown>
}

export type BuilderAiEdgeDraft = {
  fromIndex: number
  toIndex: number
  label?: string
  // UML relationship metadata (used when diagramType=class_uml)
  uml?: Record<string, unknown>
}

export type BuilderAiDraft = {
  diagramType?: string
  nodes: BuilderAiNodeDraft[]
  edges: BuilderAiEdgeDraft[]
}

export const BUILDER_AI_MAX_NODES_DEFAULT = 40
export const BUILDER_SNAP_GRID = 20

const DEFAULT_NODE_WIDTH = 196
const DEFAULT_NODE_HEIGHT = 96
const UML_CLASS_NODE_WIDTH = 320

function snapToGrid(value: number, grid: number): number {
  return Math.round(value / grid) * grid
}

function nodeSizeForShape(node: BuilderAiNodeDraft): { w: number; h: number } {
  // Keep sizing consistent with how the frontend node shapes interpret width/height.
  // - square/circle: visually square wrapper
  if (typeof node.nodeKindId === "string" && node.nodeKindId.startsWith("uml-")) {
    const uml = (node as any).uml
    const attrs = Array.isArray(uml?.attributes) ? uml.attributes.length : 0
    const methods = Array.isArray(uml?.methods) ? uml.methods.length : 0
    const stereotypeRows = uml?.stereotype ? 1 : 0
    const h = Math.max(132, 72 + stereotypeRows * 18 + attrs * 20 + methods * 22)
    return { w: UML_CLASS_NODE_WIDTH, h }
  }
  // Class-diagram custom UML nodes (Actor, Boundary, etc.) use custom-uml-* and may carry uml compartments like library classes.
  if (typeof node.nodeKindId === "string" && node.nodeKindId.startsWith("custom-uml-")) {
    const uml = (node as any).uml
    if (uml && typeof uml === "object") {
      const attrs = Array.isArray(uml?.attributes) ? uml.attributes.length : 0
      const methods = Array.isArray(uml?.methods) ? uml.methods.length : 0
      if (attrs > 0 || methods > 0 || (typeof uml?.stereotype === "string" && uml.stereotype)) {
        const stereotypeRows = uml?.stereotype ? 1 : 0
        const h = Math.max(132, 72 + stereotypeRows * 18 + attrs * 20 + methods * 22)
        return { w: UML_CLASS_NODE_WIDTH, h }
      }
    }
  }
  if (node.shape === "square" || node.shape === "circle") return { w: DEFAULT_NODE_HEIGHT, h: DEFAULT_NODE_HEIGHT }
  return { w: DEFAULT_NODE_WIDTH, h: DEFAULT_NODE_HEIGHT }
}

function pruneDraftToMaxNodes(draft: BuilderAiDraft, maxNodes: number): BuilderAiDraft {
  const nodes = Array.isArray(draft.nodes) ? draft.nodes : []
  const edges = Array.isArray(draft.edges) ? draft.edges : []
  const n = nodes.length
  if (n <= maxNodes) return { diagramType: draft.diagramType, nodes, edges }

  // Layer nodes using shortest-path BFS from indegree-0 roots, then keep lowest layers.
  const indegree = new Array<number>(n).fill(0)
  const outgoing: number[][] = Array.from({ length: n }, () => [])
  for (const e of edges) {
    if (!e || typeof e.fromIndex !== "number" || typeof e.toIndex !== "number") continue
    const u = e.fromIndex
    const v = e.toIndex
    if (u < 0 || v < 0 || u >= n || v >= n) continue
    outgoing[u].push(v)
    indegree[v]++
  }
  const roots = indegree.map((d, i) => (d === 0 ? i : -1)).filter((i) => i !== -1)
  const root = roots.length ? roots[0] : 0

  const dist = new Array<number>(n).fill(Number.POSITIVE_INFINITY)
  const q: number[] = []
  if (roots.length) {
    for (const r of roots) {
      dist[r] = 0
      q.push(r)
    }
  } else {
    dist[root] = 0
    q.push(root)
  }

  while (q.length) {
    const u = q.shift()!
    for (const v of outgoing[u] ?? []) {
      const cand = dist[u] + 1
      if (cand < dist[v]) {
        dist[v] = cand
        q.push(v)
      }
    }
  }

  const withDist = nodes.map((node, i) => ({ i, node, d: Number.isFinite(dist[i]) ? dist[i] : 1_000_000 + i }))
  withDist.sort((a, b) => (a.d - b.d) || (a.i - b.i))
  const kept = withDist.slice(0, maxNodes).map((x) => x.i)
  const keptSet = new Set(kept)

  const indexMap = new Map<number, number>() // old index -> new index
  kept.forEach((oldIdx, newIdx) => indexMap.set(oldIdx, newIdx))

  const prunedNodes = kept.map((oldIdx) => nodes[oldIdx])
  const prunedEdges: BuilderAiEdgeDraft[] = []
  const edgeSeen = new Set<string>()
  for (const e of edges) {
    if (!e || typeof e.fromIndex !== "number" || typeof e.toIndex !== "number") continue
    const u = e.fromIndex
    const v = e.toIndex
    if (!keptSet.has(u) || !keptSet.has(v)) continue
    if (u === v) continue
    const nu = indexMap.get(u)
    const nv = indexMap.get(v)
    if (nu == null || nv == null) continue
    const key = `${nu}->${nv}`
    if (edgeSeen.has(key)) continue
    edgeSeen.add(key)
    prunedEdges.push({
      fromIndex: nu,
      toIndex: nv,
      label: typeof (e as any).label === "string" ? String((e as any).label) : undefined,
    })
  }

  // Edge cap to keep the canvas readable and fast.
  const maxEdges = maxNodes * 8
  if (prunedEdges.length > maxEdges) prunedEdges.length = maxEdges

  return { diagramType: draft.diagramType, nodes: prunedNodes, edges: prunedEdges }
}

export function layoutCenterTopToBottom(draft: BuilderAiDraft, maxNodes: number = BUILDER_AI_MAX_NODES_DEFAULT) {
  const pruned = pruneDraftToMaxNodes(draft, maxNodes)
  const nodes = pruned.nodes
  const edges = pruned.edges
  const n = nodes.length
  if (n === 0) return { nodes: [], edges: [] }
  const dt = (pruned.diagramType ?? "").toString().trim().toLowerCase()
  const isClass =
    dt === "class_uml" || dt === "domain_class_diagram" || dt === "database_schema"

  const indegree = new Array<number>(n).fill(0)
  const outgoing: number[][] = Array.from({ length: n }, () => [])
  for (const e of edges) {
    if (!e) continue
    const u = e.fromIndex
    const v = e.toIndex
    if (u < 0 || v < 0 || u >= n || v >= n) continue
    outgoing[u].push(v)
    indegree[v]++
  }
  const roots = indegree.map((d, i) => (d === 0 ? i : -1)).filter((i) => i !== -1)
  const root = roots.length ? roots[0] : 0

  const dist = new Array<number>(n).fill(Number.POSITIVE_INFINITY)
  const q: number[] = []
  if (roots.length) {
    for (const r of roots) {
      dist[r] = 0
      q.push(r)
    }
  } else {
    dist[root] = 0
    q.push(root)
  }

  while (q.length) {
    const u = q.shift()!
    for (const v of outgoing[u] ?? []) {
      const cand = dist[u] + 1
      if (cand < dist[v]) {
        dist[v] = cand
        q.push(v)
      }
    }
  }

  // Assign nodes to layers by shortest distance (cycles are allowed; distances converge naturally).
  const layerNodes = new Map<number, number[]>()
  for (let i = 0; i < n; i++) {
    const d = Number.isFinite(dist[i]) ? dist[i] : 1_000_000 + i
    const layer = d
    const list = layerNodes.get(layer) ?? []
    list.push(i)
    layerNodes.set(layer, list)
  }

  // Normalize layer values to 0..L for stable spacing.
  const sortedLayers = Array.from(layerNodes.keys()).sort((a, b) => a - b)
  const layerId = new Map<number, number>()
  sortedLayers.forEach((layerValue, idx) => layerId.set(layerValue, idx))

  // Architecture diagrams want maximum readability with lots of whitespace.
  // Class diagrams still need whitespace (UML boxes are information-dense); use larger gaps
  // to prevent congested diagrams and overlapping edge labels.
  const LAYER_GAP_Y = isClass ? 360 : 420
  const NODE_GAP_X = isClass ? 720 : 620
  const baseX = isClass ? 980 : 860

  const resultNodes: Array<{
    id: string
    type: string
    position: { x: number; y: number }
    shape?: string
    width?: number
    height?: number
    data: Record<string, unknown>
  }> = []

  const newIds = nodes.map((_, i) => `node-ai-${Date.now()}-${i}`)

  // Place per normalized layer.
  for (const layerValue of sortedLayers) {
    const normalizedLayer = layerId.get(layerValue) ?? 0
    const indices = (layerNodes.get(layerValue) ?? []).slice().sort((a, b) => a - b)
    const m = indices.length
    // Center the whole layer horizontally.
    for (let j = 0; j < m; j++) {
      const nodeIndex = indices[j]
      const node = nodes[nodeIndex]

      const x = baseX + (j - (m - 1) / 2) * NODE_GAP_X
      const y = normalizedLayer * LAYER_GAP_Y

      const { w, h } = nodeSizeForShape(node)

      resultNodes.push({
        id: newIds[nodeIndex],
        type: "custom",
        position: {
          x: snapToGrid(x, BUILDER_SNAP_GRID),
          y: snapToGrid(y, BUILDER_SNAP_GRID),
        },
        shape: node.shape ?? "rectangle",
        width: w,
        height: h,
        data: {
          nodeKind: node.nodeKindId,
          label: node.label,
          description: node.description ?? "",
          status: "idle",
          config: node.config ?? {},
          ...(node.uml && typeof node.uml === "object" ? { uml: node.uml } : {}),
        },
      })
    }
  }

  // Shift to keep all x>=0 (nice for the canvas).
  const minX = Math.min(...resultNodes.map((n) => n.position.x))
  if (minX < 0) {
    const shift = Math.abs(minX) + BUILDER_SNAP_GRID * 2
    for (const rn of resultNodes) rn.position.x += shift
  }

  const resultEdges: Array<{
    id: string
    source: string
    target: string
    label?: string
    data?: { label?: string }
  }> = []

  // Convert index edges to id edges.
  const edgeSeen = new Set<string>()
  for (let k = 0; k < edges.length; k++) {
    const e = edges[k]
    if (!e) continue
    const u = e.fromIndex
    const v = e.toIndex
    if (u === v) continue
    if (u < 0 || v < 0 || u >= n || v >= n) continue
    const sourceId = newIds[u]
    const targetId = newIds[v]
    const key = `${sourceId}->${targetId}`
    if (edgeSeen.has(key)) continue
    edgeSeen.add(key)
    const label = typeof (e as any).label === "string" ? String((e as any).label) : undefined
    const uml = (e as any)?.uml && typeof (e as any).uml === "object" ? (e as any).uml : undefined
    resultEdges.push({
      id: `edge-ai-${Date.now()}-${k}`,
      source: sourceId,
      target: targetId,
      label,
      data: label || uml ? { ...(label ? { label } : {}), ...(uml ? { uml } : {}) } : undefined,
    })
  }

  return { nodes: resultNodes, edges: resultEdges }
}

