import { useQuery } from "@tanstack/react-query"

type UserRole = "admin" | "engineer" | "finops_analyst"

export type MeResponse = {
  user: null | {
    id: string
    email: string
    name: string | null
    role: UserRole
    avatarUrl?: string | null
    authProvider?: "google" | "password" | null
  }
}

const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:3002").replace(/\/$/, "")

async function fetchMe(): Promise<MeResponse> {
  const res = await fetch(`${API_BASE}/api/me`, { credentials: "include" })
  if (!res.ok) throw new Error("Failed to load session")
  const j = (await res.json()) as { data?: MeResponse }
  return j.data ?? { user: null }
}

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: fetchMe,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  })
}

