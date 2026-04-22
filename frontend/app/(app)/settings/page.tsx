import { SettingsPageClient } from "@/features/settings/ui/SettingsPageClient"
import { Suspense } from "react"

export default function SettingsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-muted-foreground">Loading…</div>}>
      <SettingsPageClient />
    </Suspense>
  )
}

