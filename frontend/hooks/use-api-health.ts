import { useQuery } from "@tanstack/react-query"

interface HealthResponse {
  status: string
  service?: string
}

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:3001"

export function useApiHealth() {
  return useQuery({
    queryKey: ["api-health"],
    queryFn: async (): Promise<HealthResponse> => {
      const response = await fetch(`${API_BASE_URL}/health`)
      if (!response.ok) {
        throw new Error("Backend health endpoint is unavailable")
      }
      return response.json()
    },
    staleTime: 30000,
  })
}
