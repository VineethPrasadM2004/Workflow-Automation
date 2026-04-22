import { create } from "zustand"
import { persist } from "zustand/middleware"
import type { NodeDefinition, NodeConfigField } from "@/lib/node-registry"
import { Box } from "lucide-react"

const STORAGE_KEY = "flowops-custom-nodes"

interface CustomNodesState {
  customNodes: NodeDefinition[]
  addCustomNode: (node: NodeDefinition) => void
  removeCustomNode: (id: string) => void
}

export const useCustomNodesStore = create<CustomNodesState>()(
  persist(
    (set) => ({
      customNodes: [],
      addCustomNode: (node) =>
        set((s) => ({
          customNodes: [...s.customNodes.filter((n) => n.id !== node.id), node],
        })),
      removeCustomNode: (id) =>
        set((s) => ({
          customNodes: s.customNodes.filter((n) => n.id !== id),
        })),
    }),
    {
      name: STORAGE_KEY,
      partialize: (state) => ({
        customNodes: state.customNodes.map((n) => ({
          ...n,
          // Component functions are not serializable; restore icon on hydrate.
          icon: undefined,
        })),
      }),
      merge: (persistedState, currentState) => {
        const ps = persistedState as Partial<CustomNodesState> | undefined
        const restoredNodes = (ps?.customNodes ?? []).map((n) => ({
          ...n,
          icon: Box,
        })) as NodeDefinition[]
        return {
          ...currentState,
          ...(ps ?? {}),
          customNodes: restoredNodes,
        }
      },
    }
  )
)
