export type TechAccent =
  | "emerald"
  | "amber"
  | "blue"
  | "rose"
  | "violet"
  | "cyan"
  | "neutral"

export type TechIconConfig = {
  techKey?: string | null
  techSlug?: string | null
  logoUrl?: string | null
}

type TechIconSpec = {
  slug: string
}

// Curated mapping for common tech stacks. Uses Simple Icons slugs.
const TECH_ICON_REGISTRY: Record<string, TechIconSpec> = {
  // Data
  postgres: { slug: "postgresql" },
  postgresql: { slug: "postgresql" },
  mysql: { slug: "mysql" },
  mariadb: { slug: "mariadb" },
  sqlite: { slug: "sqlite" },
  mongodb: { slug: "mongodb" },
  dynamodb: { slug: "amazondynamodb" },
  "aws-dynamodb": { slug: "amazondynamodb" },
  firestore: { slug: "firebase" },
  cosmosdb: { slug: "azurecosmosdb" },
  "azure-cosmos-db": { slug: "azurecosmosdb" },
  mssql: { slug: "microsoftsqlserver" },
  "sql-server": { slug: "microsoftsqlserver" },
  oracle: { slug: "oracle" },
  elasticsearch: { slug: "elasticsearch" },
  opensearch: { slug: "opensearch" },
  clickhouse: { slug: "clickhouse" },
  snowflake: { slug: "snowflake" },
  bigquery: { slug: "googlebigquery" },
  "google-bigquery": { slug: "googlebigquery" },
  redis: { slug: "redis" },
  memcached: { slug: "memcached" },
  kafka: { slug: "apachekafka" },
  "apache-kafka": { slug: "apachekafka" },
  rabbitmq: { slug: "rabbitmq" },
  sqs: { slug: "amazonsqs" },
  "aws-sqs": { slug: "amazonsqs" },
  sns: { slug: "amazonsns" },
  "aws-sns": { slug: "amazonsns" },
  pubsub: { slug: "googlecloudpubsub" },
  "gcp-pubsub": { slug: "googlecloudpubsub" },

  // App
  nextjs: { slug: "nextdotjs" },
  react: { slug: "react" },
  nodejs: { slug: "nodedotjs" },
  "node-js": { slug: "nodedotjs" },
  fastify: { slug: "fastify" },
  express: { slug: "express" },
  nestjs: { slug: "nestjs" },
  "nest-js": { slug: "nestjs" },
  graphql: { slug: "graphql" },
  apollo: { slug: "apollographql" },
  trpc: { slug: "trpc" },
  typescript: { slug: "typescript" },
  javascript: { slug: "javascript" },
  python: { slug: "python" },
  fastapi: { slug: "fastapi" },
  django: { slug: "django" },
  flask: { slug: "flask" },
  java: { slug: "openjdk" },
  spring: { slug: "spring" },
  springboot: { slug: "springboot" },
  dotnet: { slug: "dotnet" },
  "aspnet-core": { slug: "dotnet" },
  go: { slug: "go" },
  rust: { slug: "rust" },
  nginx: { slug: "nginx" },
  envoy: { slug: "envoyproxy" },
  traefik: { slug: "traefikproxy" },
  kong: { slug: "kong" },

  // DevOps / Obs
  kubernetes: { slug: "kubernetes" },
  k8s: { slug: "kubernetes" },
  docker: { slug: "docker" },
  terraform: { slug: "terraform" },
  helm: { slug: "helm" },
  prometheus: { slug: "prometheus" },
  grafana: { slug: "grafana" },
  opentelemetry: { slug: "opentelemetry" },
  "open-telemetry": { slug: "opentelemetry" },
  jaeger: { slug: "jaeger" },
  loki: { slug: "grafana" },
  datadog: { slug: "datadog" },
  newrelic: { slug: "newrelic" },
  sentry: { slug: "sentry" },
  "github-actions": { slug: "githubactions" },
  github: { slug: "github" },
  gitlab: { slug: "gitlab" },
  jenkins: { slug: "jenkins" },

  // Cloud (a few)
  "aws-api-gateway": { slug: "amazonapigateway" },
  apigateway: { slug: "amazonapigateway" },
  "aws-lambda": { slug: "awslambda" },
  "aws-ecs": { slug: "amazonecs" },
  "aws-s3": { slug: "amazons3" },
  s3: { slug: "amazons3" },
  rds: { slug: "amazonrds" },
  cloudfront: { slug: "amazoncloudfront" },
  "gcp-cloud-run": { slug: "googlecloudrun" },
  "gcp-cloud-storage": { slug: "googlecloudstorage" },
  gcs: { slug: "googlecloudstorage" },
  "azure-functions": { slug: "azurefunctions" },
  cloudflare: { slug: "cloudflare" },
  vercel: { slug: "vercel" },
  netlify: { slug: "netlify" },
}

function normalizeKey(s: string) {
  return s.trim().toLowerCase()
}

function normalizeLookupCandidates(raw: string): string[] {
  const base = normalizeKey(raw)
  const cleaned = base.replace(/[^a-z0-9-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "")
  const noDashes = cleaned.replace(/-/g, "")
  const stripPrefixes = (s: string) =>
    s
      .replace(/^aws-/, "")
      .replace(/^gcp-/, "")
      .replace(/^azure-/, "")
      .replace(/^google-/, "")
      .replace(/^amazon-/, "")
      .replace(/^microsoft-/, "")
  const prefStripped = stripPrefixes(cleaned)
  const prefStrippedNoDashes = stripPrefixes(noDashes)

  const out = new Set<string>()
  for (const c of [base, cleaned, noDashes, prefStripped, prefStrippedNoDashes]) {
    if (c && c !== "?") out.add(c)
  }
  return [...out]
}

function isAllowedLogoUrl(url: string) {
  // Keep this strict; expand only with explicit allowlisting.
  return url.startsWith("https://cdn.simpleicons.org/")
}

export function getTechIconSlug(cfg: TechIconConfig): string | null {
  const techKeyRaw = typeof cfg.techKey === "string" ? cfg.techKey : ""
  if (techKeyRaw) {
    for (const k of normalizeLookupCandidates(techKeyRaw)) {
      if (TECH_ICON_REGISTRY[k]) return TECH_ICON_REGISTRY[k]!.slug
    }
  }

  const techSlug = typeof cfg.techSlug === "string" ? normalizeKey(cfg.techSlug) : ""
  if (techSlug) return techSlug

  return null
}

/**
 * Returns an icon URL suitable for <img src> in the app UI.
 * We intentionally use a single color (black) and rely on CSS (dark:invert) for dark mode.
 */
export function getTechIconUrl(cfg: TechIconConfig): string | null {
  const logoUrl = typeof cfg.logoUrl === "string" ? cfg.logoUrl.trim() : ""
  if (logoUrl && isAllowedLogoUrl(logoUrl)) return logoUrl

  const slug = getTechIconSlug(cfg)
  if (!slug) return null
  // Simple Icons supports /<hexcolor> to control stroke/fill color.
  return `https://cdn.simpleicons.org/${encodeURIComponent(slug)}/111827`
}

export function getTechLettermark(cfg: TechIconConfig): string {
  const base =
    (typeof cfg.techKey === "string" && cfg.techKey.trim()) ||
    (typeof cfg.techSlug === "string" && cfg.techSlug.trim()) ||
    "?"
  const clean = String(base).trim()
  if (!clean) return "?"
  const parts = clean.split(/[^a-zA-Z0-9]+/).filter(Boolean)
  const letters = (parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")
  return letters.toUpperCase().slice(0, 2)
}

