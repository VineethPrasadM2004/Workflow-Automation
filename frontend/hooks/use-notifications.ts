import { useQuery } from "@tanstack/react-query"

const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:3002").replace(/\/$/, "")

export function useUnreadNotificationsCount(enabled: boolean) {
  return useQuery({
    queryKey: ["notifications", "unreadCount"],
    enabled,
    queryFn: async () => {
      const res = await fetch(`${API_BASE}/api/me/notifications/unread-count`, { credentials: "include" })
      if (!res.ok) throw new Error("Failed to load unread count")
      const j = (await res.json()) as { data?: { unreadCount?: number } }
      return { unreadCount: Number(j.data?.unreadCount ?? 0) }
    },
    staleTime: 10_000,
    refetchOnWindowFocus: true,
  })
}

