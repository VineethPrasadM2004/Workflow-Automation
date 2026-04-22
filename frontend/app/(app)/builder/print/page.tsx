import { Suspense } from "react"
import { BuilderPrintPageClient } from "./print-page-client"

export default function BuilderPrintPage() {
  return (
    <Suspense fallback={<div className="bg-white text-black min-h-screen p-6 text-sm">Loading…</div>}>
      <BuilderPrintPageClient />
    </Suspense>
  )
}


