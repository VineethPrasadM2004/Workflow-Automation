"use client"

import { createContext, useContext, useMemo } from "react"
import { useCustomNodesStore } from "@/stores/custom-nodes-store"
import type { NodeDefinition } from "@/lib/node-registry"

const CustomNodesContext = createContext<NodeDefinition[]>([])

export function CustomNodesProvider({ children }: { children: React.ReactNode }) {
  const customNodes = useCustomNodesStore((s) => s.customNodes)
  const value = useMemo(() => customNodes, [customNodes])
  return (
    <CustomNodesContext.Provider value={value}>
      {children}
    </CustomNodesContext.Provider>
  )
}

export function useCustomNodes() {
  return useContext(CustomNodesContext)
}
