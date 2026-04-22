"use client"

import { useMemo, useState } from "react"
import type { Node, Edge } from "@xyflow/react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Loader2, Sparkles } from "lucide-react"
import { toast } from "sonner"
import { isUmlLikeDiagramType, useBuilderStore, type DiagramType } from "@/stores/builder-store"
import { getNodeById, type NodeDefinition } from "@/lib/node-registry"
import { useCustomNodesStore } from "@/stores/custom-nodes-store"
import { Box } from "lucide-react"
import {
  useBuilderAiGenerateFinal,
  useBuilderAiPromptOptions,
  type BuilderAiDraft,
  type BuilderAiPromptOption,
} from "@/hooks/use-workflow-api"
import type { NodeShape } from "@/lib/workflow-graph/types"

const MAX_NODES = 40
const VALID_SHAPES: NodeShape[] = ["rectangle", "square", "circle", "diamond", "cylinder", "pill", "hex", "parallelogram"]

/** Keep options small so local models stay responsive. */
function optionsCountForIntent(intent: string): number {
  const n = intent.length
  if (n > 2000) return 3
  if (n > 800) return 4
  return 4
}

/** Draft size budget (options + phase-2 expansion). Final generation still uses MAX_NODES. */
function maxNodesForIntent(intent: string): number {
  const n = intent.length
  // Options generation is the "big JSON" step (options × templatePrompt × nodes/edges).
  // Keep drafts smaller for long prompts; final generation still uses MAX_NODES.
  if (n > 2000) return 12
  if (n > 800) return 16
  return 18
}

function toNodeShape(shape: unknown): NodeShape | undefined {
  if (!shape || typeof shape !== "string") return undefined
  return (VALID_SHAPES as string[]).includes(shape) ? (shape as NodeShape) : undefined
}

/** Phase-1 options may ship with empty graphs; final generation needs a structural draft aligned to the template. */
function needsDraftRefinement(_dt: DiagramType, m2: BuilderAiDraft | undefined | null): boolean {
  if (!m2) return true
  const n = Array.isArray(m2.nodes) ? m2.nodes.length : 0
  const e = Array.isArray(m2.edges) ? m2.edges.length : 0
  if (n === 0) return true
  if (n >= 2 && e === 0) return true
  return false
}

function estimateNodesFromTemplatePrompt(templatePrompt: string | null | undefined): number | null {
  const t = (templatePrompt ?? "").toString()
  if (!t.trim()) return null
  const lower = t.toLowerCase()
  const start = lower.indexOf("components:")
  if (start === -1) return null
  const rest = t.slice(start + "components:".length)
  // Stop at next major section marker.
  const stopIdx = (() => {
    const markers = ["connections:", "decisions", "loops:", "storage", "async", "constraints:"]
    const hay = rest.toLowerCase()
    let best = -1
    for (const m of markers) {
      const i = hay.indexOf(m)
      if (i !== -1) best = best === -1 ? i : Math.min(best, i)
    }
    return best
  })()
  const section = stopIdx === -1 ? rest : rest.slice(0, stopIdx)
  const lines = section
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
  // Count bullet-ish lines (ordered/unordered) or colon-separated entries.
  const count = lines.filter((l) => /^(\-|\*|\d+\.)\s+/.test(l) || l.includes(" - ") || l.includes(":")).length
  return count > 0 ? count : null
}

function ensureCustomNodeExists(nodeKindId: string, label: string, description: string | undefined, shape: unknown, customNodes: NodeDefinition[], addCustomNode: (n: NodeDefinition) => void) {
  const existing = getNodeById(nodeKindId, customNodes)
  if (existing) return
  const shapeValue = toNodeShape(shape)
  addCustomNode({
    id: nodeKindId,
    kind: "custom",
    label,
    description,
    icon: Box,
    shape: shapeValue,
    defaultConfig: {},
    configFields: [],
  })
}

export function BuilderAiDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  diagramType?: DiagramType
}) {
  const { open, onOpenChange, diagramType = "architecture_system" } = props
  const isUmlLike = isUmlLikeDiagramType(diagramType)

  const [userIntent, setUserIntent] = useState("")
  const [options, setOptions] = useState<BuilderAiPromptOption[] | null>(null)
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null)
  const [editablePrompt, setEditablePrompt] = useState<string>("")

  const customNodes = useCustomNodesStore((s) => s.customNodes)
  const addCustomNode = useCustomNodesStore((s) => s.addCustomNode)

  const pushHistory = useBuilderStore((s) => s.pushHistory)
  const setNodes = useBuilderStore((s) => s.setNodes)
  const setEdges = useBuilderStore((s) => s.setEdges)
  const requestCenterCanvas = useBuilderStore((s) => s.requestCenterCanvas)
  const setAiOverview = useBuilderStore((s) => s.setAiOverview)

  const promptOptions = useBuilderAiPromptOptions()
  const generateFinal = useBuilderAiGenerateFinal()

  function normalizeOptionsPayload(payload: any): BuilderAiPromptOption[] {
    // Depending on how the request is proxied/retried, the resolved object may be wrapped.
    const maybeOptions = payload?.options
    if (Array.isArray(maybeOptions)) return maybeOptions

    const maybeWrappedOptions = payload?.data?.options
    if (Array.isArray(maybeWrappedOptions)) return maybeWrappedOptions

    return []
  }

  const selectedOption = useMemo(() => {
    if (!options || !selectedOptionId) return null
    return options.find((o) => o.optionId === selectedOptionId) ?? null
  }, [options, selectedOptionId])

  const resetLocalState = () => {
    setOptions(null)
    setSelectedOptionId(null)
    setEditablePrompt("")
  }

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) resetLocalState()
    onOpenChange(nextOpen)
  }

  const handleGenerateOptions = async () => {
    if (!userIntent.trim()) {
      toast.error("Enter what you want the workflow to do")
      return
    }
    try {
      resetLocalState()
      const intent = userIntent.trim()
      const res = await promptOptions.mutateAsync({
        userIntent: intent,
        diagramType,
        currentEditableTemplatePrompt: null,
        optionsCount: optionsCountForIntent(intent),
        maxNodes: maxNodesForIntent(intent),
        aiAllowFallback: true,
      })

      const nextOptions = normalizeOptionsPayload(res)
      setOptions(nextOptions)
      const first = nextOptions[0]
      if (first) {
        setSelectedOptionId(first.optionId)
        setEditablePrompt(first.templatePrompt ?? "")
        void ensureOptionDraftFromTemplate(first, first.templatePrompt ?? "")
      }
    } catch (e) {
      toast.error((e as Error).message ?? "Failed to generate options")
    }
  }

  const runPhaseTwoExpansion = async (templatePrompt: string): Promise<BuilderAiDraft | null> => {
    const intent = userIntent.trim() || templatePrompt.trim().slice(0, 400)
    if (!intent.trim()) return null
    try {
      const res = await promptOptions.mutateAsync({
        userIntent: intent,
        diagramType,
        currentEditableTemplatePrompt: templatePrompt,
        optionsCount: 1,
        maxNodes: maxNodesForIntent(intent),
        aiAllowFallback: true,
      })
      const expanded = normalizeOptionsPayload(res)[0]
      return expanded?.model2Input ?? null
    } catch {
      return null
    }
  }

  const ensureOptionDraftFromTemplate = async (opt: BuilderAiPromptOption, templatePromptForExpansion: string) => {
    if (!needsDraftRefinement(diagramType, opt.model2Input)) return
    const expanded = await runPhaseTwoExpansion(templatePromptForExpansion)
    if (!expanded) return
    const normalized = { ...expanded, diagramType }
    setOptions((prev) => {
      if (!prev) return prev
      return prev.map((o) => (o.optionId === opt.optionId ? { ...o, model2Input: normalized } : o))
    })
  }

  const handleRefineOptions = async () => {
    if (!userIntent.trim()) return
    if (!editablePrompt.trim()) {
      toast.error("Editable prompt cannot be empty")
      return
    }
    try {
      setOptions(null)
      const intent = userIntent.trim()
      const res = await promptOptions.mutateAsync({
        userIntent: intent,
        diagramType,
        currentEditableTemplatePrompt: editablePrompt,
        optionsCount: optionsCountForIntent(intent),
        maxNodes: maxNodesForIntent(intent),
        aiAllowFallback: true,
      })

      const nextOptions = normalizeOptionsPayload(res)
      setOptions(nextOptions)
      const first = nextOptions[0]
      if (first) {
        setSelectedOptionId(first.optionId)
        setEditablePrompt(first.templatePrompt ?? "")
        void ensureOptionDraftFromTemplate(first, first.templatePrompt ?? "")
      }
    } catch (e) {
      toast.error((e as Error).message ?? "Failed to refine options")
    }
  }

  const handleApplyFinal = async () => {
    if (!selectedOption) return
    if (!editablePrompt.trim()) {
      toast.error("Choose or edit a template prompt before generating the diagram")
      return
    }
    try {
      let model2Input: BuilderAiDraft = {
        ...(selectedOption.model2Input ?? { nodes: [], edges: [] }),
        diagramType,
      }
      if (needsDraftRefinement(diagramType, model2Input)) {
        const expanded = await runPhaseTwoExpansion(editablePrompt.trim())
        if (expanded) {
          model2Input = { ...expanded, diagramType }
          setOptions((prev) => {
            if (!prev) return prev
            return prev.map((o) =>
              o.optionId === selectedOption.optionId ? { ...o, model2Input: model2Input } : o
            )
          })
        }
      }

      const res = await generateFinal.mutateAsync({
        // Final diagram follows the chosen editable prompt only; original intent is omitted on purpose.
        userIntent: "",
        diagramType,
        currentEditableTemplatePrompt: editablePrompt,
        model2Input,
        maxNodes: MAX_NODES,
        aiAllowFallback: true,
      })

      const nextNodes = (res.nodes ?? []) as Node[]
      const nextEdges = (res.edges ?? []) as Edge[]

      // Align labels for architecture nodes only.
      // For UML/class diagrams, labels must remain the domain class/table names (not the palette label like "Entity").
      if (!isUmlLike) {
        for (const n of nextNodes as any[]) {
          const data = (n.data ?? {}) as Record<string, unknown>
          const nodeKindId = String(data.nodeKind ?? "")
          if (!nodeKindId) continue
          const def = getNodeById(nodeKindId, customNodes)
          if (def) {
            n.data = { ...data, label: def.label }
            if (def.shape && (n.shape == null || n.shape === "")) n.shape = def.shape
          }
        }
      }

      const designNotes = typeof (res as { designNotes?: string }).designNotes === "string"
        ? (res as { designNotes?: string }).designNotes!.trim()
        : ""
      if (designNotes) {
        setAiOverview(designNotes)
        let toastId: string | number | undefined
        toastId = toast.message(isUmlLike ? "Class diagram notes" : "Architecture overview", {
          description: designNotes.length > 1200 ? `${designNotes.slice(0, 1200)}…` : designNotes,
          duration: 45_000,
          action: {
            label: "Close",
            onClick: () => toastId !== undefined && toast.dismiss(toastId),
          },
        })
      }

      // Ensure custom nodes exist so the canvas can render icons/styles consistently.
      for (const n of nextNodes as any[]) {
        const data = (n.data ?? {}) as any
        const nodeKindId = String(data.nodeKind ?? "")
        if (!nodeKindId) continue
        const label = String(data.label ?? nodeKindId)
        const description = typeof data.description === "string" ? data.description : undefined
        ensureCustomNodeExists(nodeKindId, label, description, n.shape, customNodes, addCustomNode)
      }

      pushHistory(nextNodes, nextEdges)
      setNodes(nextNodes)
      setEdges(nextEdges)
      requestCenterCanvas()

      onOpenChange(false)
    } catch (e) {
      toast.error((e as Error).message ?? "Failed to generate final workflow")
    }
  }

  const isGenerating = promptOptions.isPending || generateFinal.isPending

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="w-[calc(100vw-1.5rem)] sm:w-full sm:max-w-4xl lg:max-w-5xl max-h-[85vh] overflow-hidden flex flex-col min-h-0">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="w-4 h-4" />
            AI Generate Workflow
          </DialogTitle>
          <DialogDescription>
            Enter a brief goal, then generate several detailed prompt variants. Pick one, edit it if needed, then generate
            the diagram — the final output follows only the prompt you confirm, not the original one-liner.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 min-h-0 space-y-5 overflow-auto pr-1">
          <div className="space-y-2">
            <Label>What should this workflow do?</Label>
            {/* Textarea is much more usable on mobile for long intents */}
            <div className="hidden sm:block">
              <Input
                id="builder-ai-intent"
                aria-label="What should this workflow do?"
                value={userIntent}
                onChange={(e) => setUserIntent(e.target.value)}
                placeholder="e.g., User login -> auth -> API -> DB -> notifications"
                className="h-10 py-2 leading-6"
              />
            </div>
            <div className="sm:hidden">
              <Textarea
                id="builder-ai-intent-mobile"
                aria-label="What should this workflow do?"
                value={userIntent}
                onChange={(e) => setUserIntent(e.target.value)}
                placeholder="e.g., User login -> auth -> API -> DB -> notifications"
                rows={4}
                className="leading-6"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <Button
              type="button"
              className="w-full sm:w-auto"
              onClick={handleGenerateOptions}
              disabled={isGenerating || !userIntent.trim()}
            >
              {promptOptions.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
              Generate options
            </Button>
            <Button
              type="button"
              className="w-full sm:w-auto"
              variant="outline"
              onClick={handleRefineOptions}
              disabled={isGenerating || !editablePrompt.trim()}
            >
              {promptOptions.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
              Refine options
            </Button>
          </div>

          {options !== null ? (
            <div className="grid gap-4 md:grid-cols-2 min-h-0">
              <div className="space-y-3 min-h-0">
                <Label>Options</Label>
                <div className="max-h-72 md:max-h-[50vh] overflow-auto space-y-2 pr-2">
                  {options.map((o) => {
                    const nodeCount = o.model2Input?.nodes?.length ?? 0
                    const edgeCount = o.model2Input?.edges?.length ?? 0
                    const estNodes = nodeCount > 0 ? null : estimateNodesFromTemplatePrompt(o.templatePrompt)
                    const selected = o.optionId === selectedOptionId
                    return (
                      <button
                        key={o.optionId}
                        type="button"
                        onClick={() => {
                          setSelectedOptionId(o.optionId)
                          setEditablePrompt(o.templatePrompt ?? "")
                          void ensureOptionDraftFromTemplate(o, o.templatePrompt ?? "")
                        }}
                        className={[
                          "w-full text-left border rounded-lg p-3 transition-colors",
                          selected ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50",
                        ].join(" ")}
                      >
                        <div className="font-medium">{o.title}</div>
                        <div className="text-xs text-muted-foreground mt-1">
                          {nodeCount > 0 ? (
                            <>
                              {nodeCount} nodes, {edgeCount} edges
                            </>
                          ) : estNodes != null ? (
                            <>Estimated {estNodes} nodes</>
                          ) : (
                            <>Estimating nodes…</>
                          )}
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="space-y-3 min-h-0">
                <Label>Editable template prompt</Label>
                <Textarea
                  value={editablePrompt}
                  onChange={(e) => setEditablePrompt(e.target.value)}
                  placeholder="Edit the prompt here, then click “Refine options”."
                  rows={10}
                  className="bg-background/60"
                />

                <Button
                  type="button"
                  className="w-full sm:w-auto"
                  onClick={handleApplyFinal}
                  disabled={!selectedOption || isGenerating}
                >
                  {generateFinal.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                  Generate diagram
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  )
}

