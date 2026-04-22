import { Suspense } from "react"
import { BuilderPageClient } from "@/features/workflows/ui/BuilderPageClient"

export default function BuilderPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading builder…</div>}>
      <BuilderPageClient />
    </Suspense>
  )
}

