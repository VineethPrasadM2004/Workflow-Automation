import { z } from "zod"

export const workflowMetadataSchema = z.object({
  name: z.string().min(1),
  key: z.string().min(1).regex(/^[a-z0-9-]+$/),
  description: z.string().optional(),
  category: z.string().optional(),
  tags: z.array(z.string()).optional(),
  diagramType: z.enum(["architecture_system", "class_uml", "domain_class_diagram", "database_schema"]).optional(),
})

export type DiagramType = "architecture_system" | "class_uml" | "domain_class_diagram" | "database_schema"

export function normalizeDiagramType(value: unknown): DiagramType {
  const v = typeof value === "string" ? value.trim().toLowerCase() : ""
  if (v === "class_uml") return "class_uml"
  if (v === "domain_class_diagram") return "domain_class_diagram"
  if (v === "database_schema") return "database_schema"
  return "architecture_system"
}

export const nodeSchema = z
  .object({
    id: z.string(),
    type: z.string(),
    position: z.object({ x: z.number(), y: z.number() }),
    shape: z.string().optional(),
    width: z.number().optional(),
    height: z.number().optional(),
    data: z.record(z.string(), z.unknown()),
  })
  .passthrough()

export const edgeSchema = z
  .object({
    id: z.string(),
    source: z.string(),
    target: z.string(),
    sourceHandle: z.string().optional(),
    targetHandle: z.string().optional(),
    label: z.string().optional(),
    data: z.record(z.string(), z.unknown()).optional(),
  })
  .passthrough()

