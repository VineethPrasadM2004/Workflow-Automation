import type { LucideIcon } from "lucide-react"
import type { NodeShape } from "@/lib/workflow-graph/types"
import {
  Cloud,
  Database,
  Server,
  Cpu,
  Network,
  Shield,
  KeyRound,
  MessageSquare,
  Boxes,
  HardDrive,
  Activity,
  Workflow,
  GitBranch,
  Globe,
  Box,
  StickyNote,
  Package,
} from "lucide-react"

/**
 * Tech-catalog based taxonomy (replaces trigger/condition/action).
 * Stored on nodes as `type` (via createNodeFromDefinition) and on definitions as `kind`.
 */
export type NodeCategory =
  | "cloud:aws"
  | "cloud:azure"
  | "cloud:gcp"
  | "data:db"
  | "data:cache"
  | "data:queue"
  | "app:frontend"
  | "app:backend"
  | "security"
  | "observability"
  | "devops"
  | "uml"
  | "custom"

export interface NodeConfigField {
  key: string
  label: string
  type: "text" | "number" | "select" | "textarea" | "switch" | "secret"
  required?: boolean
  placeholder?: string
  options?: { value: string; label: string }[]
  defaultValue?: string | number | boolean
}

export interface NodeDefinition {
  id: string
  kind: NodeCategory
  label: string
  icon: LucideIcon
  /**
   * Optional stable tech key used to render a real tech icon/logo.
   * If omitted, we default to using `id`.
   */
  techKey?: string
  shape?: NodeShape
  description?: string
  defaultConfig: Record<string, unknown>
  configFields: NodeConfigField[]
}

/**
 * Minimal, high-signal tech catalog for architecture diagrams.
 * We can expand this list over time or load it from a JSON catalog.
 */
export const NODE_REGISTRY: NodeDefinition[] = [
  // Cloud
  { id: "aws-api-gateway", kind: "cloud:aws", label: "API Gateway", icon: Cloud, description: "Public entrypoint for APIs", defaultConfig: {}, configFields: [] },
  { id: "aws-lambda", kind: "cloud:aws", label: "Lambda", icon: Cpu, description: "Serverless compute", defaultConfig: {}, configFields: [] },
  { id: "aws-ecs", kind: "cloud:aws", label: "ECS Service", icon: Server, description: "Containerized service", defaultConfig: {}, configFields: [] },
  { id: "aws-s3", kind: "cloud:aws", label: "S3 Bucket", icon: HardDrive, description: "Object storage", shape: "cylinder", defaultConfig: {}, configFields: [] },
  { id: "gcp-cloud-run", kind: "cloud:gcp", label: "Cloud Run", icon: Server, description: "Containerized service", defaultConfig: {}, configFields: [] },
  { id: "azure-functions", kind: "cloud:azure", label: "Azure Functions", icon: Cpu, description: "Serverless compute", defaultConfig: {}, configFields: [] },

  // Data
  { id: "postgres", kind: "data:db", label: "PostgreSQL", icon: Database, description: "Relational database", shape: "cylinder", defaultConfig: {}, configFields: [] },
  { id: "mysql", kind: "data:db", label: "MySQL", icon: Database, description: "Relational database", shape: "cylinder", defaultConfig: {}, configFields: [] },
  { id: "redis", kind: "data:cache", label: "Redis", icon: Boxes, description: "In-memory cache", defaultConfig: {}, configFields: [] },
  { id: "kafka", kind: "data:queue", label: "Kafka", icon: MessageSquare, description: "Event streaming", defaultConfig: {}, configFields: [] },
  { id: "rabbitmq", kind: "data:queue", label: "RabbitMQ", icon: MessageSquare, description: "Message broker", defaultConfig: {}, configFields: [] },

  // App
  { id: "nextjs", kind: "app:frontend", label: "Next.js", icon: Globe, description: "Frontend / SSR web app", defaultConfig: {}, configFields: [] },
  { id: "react", kind: "app:frontend", label: "React", icon: Box, description: "UI library", defaultConfig: {}, configFields: [] },
  { id: "nodejs", kind: "app:backend", label: "Node.js API", icon: Server, description: "Backend service", defaultConfig: {}, configFields: [] },
  { id: "fastify", kind: "app:backend", label: "Fastify", icon: Workflow, description: "Node.js web framework", defaultConfig: {}, configFields: [] },

  // Security / Observability / DevOps
  { id: "oauth", kind: "security", label: "OAuth/OIDC", icon: KeyRound, description: "Authentication", defaultConfig: {}, configFields: [] },
  { id: "waf", kind: "security", label: "WAF", icon: Shield, description: "Web application firewall", defaultConfig: {}, configFields: [] },
  { id: "prometheus", kind: "observability", label: "Prometheus", icon: Activity, description: "Metrics", defaultConfig: {}, configFields: [] },
  { id: "grafana", kind: "observability", label: "Grafana", icon: Activity, description: "Dashboards", defaultConfig: {}, configFields: [] },
  { id: "github-actions", kind: "devops", label: "GitHub Actions", icon: GitBranch, description: "CI/CD", defaultConfig: {}, configFields: [] },
  { id: "kubernetes", kind: "devops", label: "Kubernetes", icon: Network, description: "Container orchestration", defaultConfig: {}, configFields: [] },

  // UML
  { id: "uml-class", kind: "uml", label: "Class", icon: Box, description: "UML class", defaultConfig: { umlTemplate: "class" }, configFields: [] },
  { id: "uml-interface", kind: "uml", label: "Interface", icon: Box, description: "UML interface", defaultConfig: { umlTemplate: "interface" }, configFields: [] },
  { id: "uml-abstract", kind: "uml", label: "Abstract Class", icon: Box, description: "UML abstract class", defaultConfig: { umlTemplate: "abstract" }, configFields: [] },
  { id: "uml-enum", kind: "uml", label: "Enum", icon: Box, description: "UML enum", defaultConfig: { umlTemplate: "enum" }, configFields: [] },
  { id: "uml-table", kind: "uml", label: "Table", icon: Database, description: "Relational table / persistence model", defaultConfig: { umlTemplate: "table" }, configFields: [] },
  { id: "uml-note", kind: "uml", label: "Note", icon: StickyNote, description: "UML note", defaultConfig: { umlTemplate: "note" }, configFields: [] },
  { id: "uml-package", kind: "uml", label: "Package", icon: Package, description: "UML package/group", defaultConfig: { umlTemplate: "package" }, configFields: [] },
  // Domain templates
  { id: "uml-entity", kind: "uml", label: "Entity", icon: Box, description: "Domain entity template", defaultConfig: { umlTemplate: "entity" }, configFields: [] },
  { id: "uml-value-object", kind: "uml", label: "Value Object", icon: Box, description: "Domain value object template", defaultConfig: { umlTemplate: "valueObject" }, configFields: [] },
  { id: "uml-service", kind: "uml", label: "Service", icon: Box, description: "Domain service template", defaultConfig: { umlTemplate: "service" }, configFields: [] },
  { id: "uml-repository", kind: "uml", label: "Repository", icon: Box, description: "Repository template", defaultConfig: { umlTemplate: "repository" }, configFields: [] },
]

export function getNodeById(id: string, customNodes: NodeDefinition[] = []): NodeDefinition | undefined {
  const fromCustom = customNodes.find((n) => n.id === id)
  if (fromCustom) return fromCustom
  return NODE_REGISTRY.find((n) => n.id === id)
}

export function getAllNodes(customNodes: NodeDefinition[] = []): NodeDefinition[] {
  return [...NODE_REGISTRY, ...customNodes]
}

export function getNodesByKind(kind: NodeCategory, customNodes: NodeDefinition[] = []): NodeDefinition[] {
  return getAllNodes(customNodes).filter((n) => n.kind === kind)
}

export function searchNodes(query: string, customNodes: NodeDefinition[] = []): NodeDefinition[] {
  const all = getAllNodes(customNodes)
  const q = query.toLowerCase().trim()
  if (!q) return all
  return all.filter(
    (n) =>
      n.label.toLowerCase().includes(q) ||
      n.id.toLowerCase().includes(q) ||
      (n.description?.toLowerCase().includes(q) ?? false)
  )
}

export function createNodeFromDefinition(def: NodeDefinition, position: { x: number; y: number }, id?: string) {
  const generatedId = `node-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const isUml = def.id.startsWith("uml-")
  const umlTemplate = typeof (def.defaultConfig as any)?.umlTemplate === "string" ? String((def.defaultConfig as any).umlTemplate) : ""
  const umlDefaults = (() => {
    if (!isUml) return null
    if (umlTemplate === "note") {
      return {
        stereotype: "",
        attributes: [],
        methods: [],
        note: "Add a note…",
      }
    }
    if (umlTemplate === "package") {
      return {
        stereotype: "",
        attributes: [],
        methods: [],
        packageName: def.label,
      }
    }
    const stereotype =
      umlTemplate === "interface"
        ? "interface"
        : umlTemplate === "abstract"
          ? "abstract"
          : umlTemplate === "enum"
            ? "enum"
            : umlTemplate === "table"
              ? "table"
            : ""
    const label =
      umlTemplate === "entity"
        ? "Entity"
        : umlTemplate === "valueObject"
          ? "ValueObject"
          : umlTemplate === "service"
            ? "Service"
            : umlTemplate === "repository"
              ? "Repository"
              : umlTemplate === "table"
                ? "TableName"
              : def.label
    const attrs =
      umlTemplate === "enum"
        ? [{ name: "VALUE_A", type: "", visibility: "public" }]
        : umlTemplate === "table"
          ? [
              { name: "id", type: "uuid", visibility: "public" },
              { name: "created_at", type: "timestamp", visibility: "public" },
            ]
        : [{ name: "id", type: "string", visibility: "public" }]
    const methods =
      umlTemplate === "table"
        ? []
        : umlTemplate === "repository"
        ? [
            { name: "findById", returnType: "Entity", visibility: "public", params: [{ name: "id", type: "string" }] },
            { name: "save", returnType: "void", visibility: "public", params: [{ name: "entity", type: "Entity" }] },
          ]
        : umlTemplate === "service"
          ? [{ name: "execute", returnType: "void", visibility: "public", params: [] }]
          : [{ name: "save", returnType: "void", visibility: "public", params: [] }]
    return { stereotype, attributes: attrs, methods, __labelOverride: label }
  })()
  return {
    id: id ?? generatedId,
    type: def.kind,
    position,
    shape: def.shape ?? "rectangle",
    width: isUml ? 320 : 196,
    height: isUml ? (umlTemplate === "note" ? 180 : umlTemplate === "package" ? 220 : umlTemplate === "table" ? 170 : 156) : 96,
    data: {
      nodeKind: def.id,
      label: (umlDefaults as any)?.__labelOverride ?? def.label,
      description: def.description,
      status: "idle",
      config: { techKey: def.techKey ?? def.id, ...def.defaultConfig },
      ...(umlDefaults
        ? {
            uml: Object.fromEntries(Object.entries(umlDefaults).filter(([k]) => !k.startsWith("__"))),
          }
        : {}),
    },
  }
}

