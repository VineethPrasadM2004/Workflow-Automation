"use client"

import { create } from "zustand"

export type FinOpsDateRange = { from: string; to: string; period: string }

interface FinOpsState {
  range: FinOpsDateRange | null
  setRange: (range: FinOpsDateRange) => void
  ensureRange: (range: FinOpsDateRange) => void
}

export const useFinOpsStore = create<FinOpsState>((set, get) => ({
  range: null,
  setRange: (range) => set({ range }),
  ensureRange: (range) => {
    if (!get().range) set({ range })
  },
}))

