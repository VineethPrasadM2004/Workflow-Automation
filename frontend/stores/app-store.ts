import { create } from "zustand"

interface AppState {
  workflowName: string
  setWorkflowName: (name: string) => void
}

export const useAppStore = create<AppState>((set) => ({
  workflowName: "Cost Anomaly Detection Workflow",
  setWorkflowName: (workflowName) => set({ workflowName }),
}))
