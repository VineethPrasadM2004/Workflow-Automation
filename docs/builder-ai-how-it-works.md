# Builder tab: AI diagram generation (Architecture + UML)

This document explains how the **Builder** tab generates diagrams using AI, how nodes/edges are represented, what backend validation/normalization is applied, and how the backend layouts the final graph.

## High-level flow (what happens when you click “AI Generate”)

The Builder AI is a **2‑phase experience** in the UI:

- **Phase 1 (options)**: AI returns several **template prompts** (editable documents). Options are intentionally kept small and JSON-safe.
- **Phase 2 (draft expansion)**: once you pick (or edit) a prompt, AI expands it into a **draft graph** (nodes + edges).
- **Final generation**: AI generates the **final spec** from the editable prompt + chosen draft, then the backend runs a deterministic layout to produce XYFlow nodes/edges with positions.

Key entrypoints:

- Frontend dialog: `frontend/components/workflow/builder-ai-dialog.tsx`
- Backend API (Fastify): `backend/src/routes.ts`
- AI service (FastAPI): `backend/ai-service/app/main.py`
- Layout: `backend/src/builder-layout.ts`

## Diagram types supported

The Builder supports multiple diagram types (stored on the workflow):

- **`architecture_system`**: system components (UI, APIs, queues, DBs, storage, observability, etc.)
- **`class_uml`**: UML class diagram (classes/interfaces/services/repositories/tables, UML metadata)
- **`domain_class_diagram`**: domain-only entities/enums (AI strips services/repos/persistence)
- **`database_schema`**: physical schema (tables + constraints/relationships)

The UI passes `diagramType` into both prompt-options and final generation.

## Frontend: Builder AI dialog (UI behavior)

File: `frontend/components/workflow/builder-ai-dialog.tsx`

### Requests made by the UI

The dialog uses 2 backend endpoints via `frontend/hooks/use-workflow-api.ts`:

- `POST /api/builder/ai/prompt-options`
- `POST /api/builder/ai/generate-final`

The frontend also performs **phase‑2 expansion** by calling `prompt-options` with:

- `optionsCount: 1`
- `currentEditableTemplatePrompt: <the selected/edited template prompt>`

This triggers the AI service to return a single option with populated `model2Input.nodes` and `model2Input.edges`.

### Why we expand drafts before “Generate diagram”

The final generator uses the **editable prompt** as the source of truth, but it also receives a **draft graph** (`model2Input`) as a structural hint.

If the draft is empty, the generator can drift or omit required components.

So the UI ensures:

- If the selected option has an empty/weak draft, it runs phase‑2 expansion first (using the **current editable prompt**).
- Then `generate-final` is called with that expanded draft.

## Backend API: routes and layout

File: `backend/src/routes.ts`

### Prompt options endpoint

`POST /api/builder/ai/prompt-options`

The Fastify backend:

- validates inputs (Zod)
- forwards the request to the AI service (with optional headers like forced provider / allow fallback)
- returns `{ data: { options: [...] } }`

### Generate final endpoint

`POST /api/builder/ai/generate-final`

The Fastify backend:

- forwards the request to the AI service
- receives an **unpositioned spec** (`diagramType`, `nodes`, `edges`, plus optional `designNotes`)
- runs deterministic layout:

`layoutCenterTopToBottom(res, maxNodes)` from `backend/src/builder-layout.ts`

and returns positioned XYFlow nodes/edges.

## AI service (FastAPI): architecture vs UML behavior

File: `backend/ai-service/app/main.py`

The AI service has two core endpoints:

- `POST /builder/ai/prompt-options`
- `POST /builder/ai/generate-final`

### Model stack and fallbacks

The system uses **Gemini-first** with fallbacks when enabled.

For **architecture diagrams**, there is a dedicated stack:

- **Primary**: Gemini 2.5 Flash
- **Fallback**: Groq `llama3-70b-8192`
- **Structured backup**: Groq `mixtral-8x7b-32768`

This is implemented via an architecture-specific helper (planner/generator stages).

### Prompt options: phase-1 vs phase-2

In `builder_prompt_options`:

- `wants_graph` is computed from whether there is an existing editable prompt:
  - If `currentEditableTemplatePrompt` is empty, the service is in **phase‑1** (prompts only).
  - If it’s present, the service is in **phase‑2** (expand prompts into draft nodes/edges).

#### Architecture (`architecture_system`)

- **Phase‑1** returns **prompt-only** options (no nodes/edges) to avoid very large JSON responses and truncation.
- **Phase‑2** returns draft graphs (nodes + edges) based on the selected template prompt.

#### UML-like (`class_uml`, `domain_class_diagram`, `database_schema`)

- Phase‑1 returns prompt-only options.
- Phase‑2 returns draft graphs with UML metadata (`node.uml`, `edge.uml`) where applicable.

### Generate final: authoritative prompt + seed draft

In `builder_generate_final`:

- `currentEditableTemplatePrompt` is treated as the **authoritative spec**.
- `model2Input` (nodes/edges) is treated as a **seed / structural hint**.

The generator is asked to:

- preserve the “core” semantic structure of the draft
- expand it to meet all requirements in the authoritative prompt
- return a strict JSON object with:

```json
{
  "designNotes": "...",
  "diagramType": "architecture_system | class_uml | domain_class_diagram | database_schema",
  "nodes": [{ "nodeKindId": "...", "label": "...", "shape": "...", "config": {} }],
  "edges": [{ "fromIndex": 0, "toIndex": 1, "label": "calls" }]
}
```

## Architecture diagrams: Planner → Generator → Validator

Architecture final generation uses a 3-step pipeline.

### Step 1: Planner agent

Input: the authoritative template prompt.

Output: compact JSON plan:

- `components`
- `services`
- `flows`
- `nonGoals`
- `notes`

The planner is explicitly instructed to include key workflow-platform items when present:

- workflow engine / execution layer
- queue + worker
- retry + DLQ
- OIDC + JWT + RBAC
- multitenancy isolation model
- event/log pipeline
- webhooks
- observability

### Step 2: Generator agent

Input:

- the main generation prompt
- `chosenDraft` (nodes/edges by index)
- `plannerOutput` JSON

Output: final structured architecture JSON (`diagramType`, `nodes`, `edges`, `designNotes`).

### Step 3: Validator + repair

After parsing/sanitization, the AI service checks quality via `_arch_detail_ok(...)`.

This validator:

- extracts “required components” from the authoritative prompt (heuristic keyword scan)
- checks if the output has evidence of these components in node kinds/labels (queue/worker/auth/observability/etc.)
- if too many are missing, triggers **one repair pass** that:
  - preserves existing structure
  - **adds missing nodes/edges** to satisfy prompt coverage
  - keeps within `maxNodes`

## UML-like diagrams: normalization and enforcement

UML-like diagram types use:

- restricted allowed node catalogs:
  - `UML_ALLOWED_NODEKINDS` (full class_uml)
  - `UML_DOMAIN_ALLOWED_NODEKINDS` (domain mode)
  - `UML_DATABASE_ALLOWED_NODEKINDS` (schema mode)

and enforcement passes such as:

- `_enforce_domain_class_diagram(...)`: strips non-domain nodes and normalizes classes to entities/enums.
- `_enforce_database_schema(...)`: normalizes to tables/enums and removes service/repo nodes; coerces class-like nodes into tables.

`_sanitize_final_spec(...)` also:

- normalizes nodeKindId prefixes (architecture custom nodes vs UML custom nodes)
- coerces/filters nodes and edges
- for UML tables, ensures methods are `[]`
- sanitizes weak edge labels
- aligns `designNotes` to what is actually present in the graph

## How “nodes” and “edges” are represented

The AI service talks in a compact, index-based draft format:

- Node: `{ nodeKindId, label, description?, shape?, config?, uml? }`
- Edge: `{ fromIndex, toIndex, label?, uml? }`

The backend then converts the final AI spec to **XYFlow nodes/edges** with:

- stable `id` generation
- `position` calculated by deterministic layout
- node `data` fields (label/description/config/uml)

## Backend layout algorithm (“formula”)

File: `backend/src/builder-layout.ts`

The layout is deterministic and designed for readability:

## Mathematical formulas used during workflow creation

This section lists the concrete formulas used when converting an AI draft (`nodes[]`, `edges[]`) into a positioned Builder canvas diagram.

### Grid snapping

All coordinates are snapped to a fixed grid size \(g = \texttt{BUILDER\_SNAP\_GRID}\):

\[
\text{snap}(v, g) = \mathrm{round}\left(\frac{v}{g}\right) \cdot g
\]

### Graph pruning limits

- **Edge cap after pruning**:

\[
\text{maxEdges} = \text{maxNodes} \cdot 8
\]

### BFS layer distance (used for both pruning order and layout layers)

Let \(G=(V,E)\) be the directed graph defined by `edges[]` over node indices.

- **Indegree**:

\[
\mathrm{indegree}(v) = \left|\{ (u \rightarrow v) \in E \}\right|
\]

- **Roots**:

\[
R = \{ v \in V \mid \mathrm{indegree}(v)=0 \}
\]

- **BFS distance** (shortest path in edge count from any root):

\[
\mathrm{dist}(v) = \min_{r \in R} \text{shortestPathEdges}(r \rightarrow v)
\]

If there are no roots, a single fallback root is chosen and BFS runs from it. If a node is unreachable, the implementation assigns it a very large effective distance to push it late in ordering.

### Pruning order (when AI returns too many nodes)

When `nodes.length > maxNodes`, nodes are sorted by increasing distance:

\[
\text{sortKey}(v) = (\mathrm{dist}(v), v)
\]

and the first `maxNodes` nodes are kept.

### Layer normalization

Raw layer values are the BFS distances. The implementation normalizes them into contiguous layers:

\[
\mathrm{normLayer}(v) = \mathrm{rank}(\mathrm{dist}(v)) \in \{0,1,\dots,L\}
\]

where `rank` maps the sorted unique distance values to consecutive integers.

### Horizontal centering within a layer

For a layer containing \(m\) nodes, nodes are placed in a centered row. For the node with layer-local index \(j \in \{0,\dots,m-1\}\):

\[
x = \texttt{baseX} + \left(j - \frac{m-1}{2}\right)\cdot \texttt{NODE\_GAP\_X}
\]

### Vertical placement by layer

\[
y = \mathrm{normLayer}(v) \cdot \texttt{LAYER\_GAP\_Y}
\]

### Final snapped position used by the canvas

\[
x' = \text{snap}(x, g), \quad y' = \text{snap}(y, g)
\]

### UML node sizing (dynamic height)

For UML nodes (`uml-*` and some `custom-uml-*`), height depends on compartments:

- \(a\) = number of attributes
- \(m\) = number of methods
- \(s\) = \(1\) if a stereotype is present, else \(0\)

\[
h = \max\left(132,\ 72 + 18s + 20a + 22m\right)
\]

UML nodes also use a fixed wider width (`UML_CLASS_NODE_WIDTH`) compared to architecture nodes.

### 1) Prune to max nodes

If the AI returns more than `maxNodes`, it prunes:

- computes indegree/outgoing adjacency from edges
- finds roots (indegree 0) and runs BFS to compute distances
- keeps nodes with smallest BFS distance first
- reindexes edges to match kept nodes
- caps edges to `maxNodes * 8`

### 2) Layering (top-to-bottom)

It recomputes BFS distances and uses them as **layers**:

- layer = shortest distance from roots
- cycles are allowed; BFS distances still converge

### 3) Spacing constants

Spacing differs for UML-like vs architecture diagrams:

- UML-like: larger vertical/horizontal gaps (UML boxes are dense)
- Architecture: slightly different baseX and spacing for readability

The code uses:

- `LAYER_GAP_Y` and `NODE_GAP_X`
- `baseX`

### 4) Placement per layer

For each layer:

- nodes are centered horizontally around `baseX`
- node position:
  - \(x = baseX + (j - (m-1)/2) * NODE_GAP_X\)
  - \(y = normalizedLayer * LAYER_GAP_Y\)
- positions are snapped to a grid (`BUILDER_SNAP_GRID`)

### 5) Node size

Node dimensions are computed from shape and (for UML) from compartment size:

- UML nodes use a larger width and dynamic height based on:
  - stereotype row
  - attribute count
  - method count

This prevents overlap and makes layout stable across runs.

## Practical debugging tips

- If options are generated but final diagram is missing components:
  - ensure phase‑2 expansion ran (draft graph exists)
  - check `designNotes` and whether validator triggered a repair
- If AI returns invalid JSON:
  - architecture options are prompt-only to avoid truncation
  - final generation uses strict JSON and fallbacks
- If diagrams are “irrelevant”:
  - the authoritative template prompt is the only scope source; ensure it explicitly lists required components and flows

