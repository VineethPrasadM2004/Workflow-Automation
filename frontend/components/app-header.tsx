"use client"

import { Bell, Search, Moon, Sun, User, Menu } from "lucide-react"
import { useTheme } from "next-themes"
import { usePathname, useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { useMe } from "@/hooks/use-me"
import { useQueryClient } from "@tanstack/react-query"
import { useUnreadNotificationsCount } from "@/hooks/use-notifications"
import { useEffect, useMemo, useState } from "react"

interface AppHeaderProps {
  onOpenSidebar?: () => void
}

export function AppHeader({ onOpenSidebar }: AppHeaderProps) {
  const { theme, setTheme } = useTheme()
  const pathname = usePathname()
  const router = useRouter()
  const isBuilderTab = pathname === "/builder"
  const queryClient = useQueryClient()
  const { data } = useMe()
  const role = data?.user?.role ?? null
  const wantsDot = role === "engineer" || role === "finops_analyst"
  const { data: unreadData } = useUnreadNotificationsCount(!!data?.user && wantsDot)
  const hasUnread = (unreadData?.unreadCount ?? 0) > 0
  const avatarUrl = data?.user?.avatarUrl ?? null
  const initials = (data?.user?.name ?? data?.user?.email ?? "U")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]!)
    .join("")
    .toUpperCase()
  const apiBase = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:3002").replace(/\/$/, "")

  const [avatarToken, setAvatarToken] = useState("")
  useEffect(() => {
    let cancelled = false
    const needsToken = !!avatarUrl
    if (!needsToken) {
      setAvatarToken("")
      return
    }
    ;(async () => {
      try {
        const res = await fetch(`${apiBase}/api/ws/token`, { credentials: "include" })
        if (!res.ok) return
        const j = (await res.json()) as { data?: { token?: string } }
        const t = j.data?.token ?? ""
        if (!cancelled) setAvatarToken(t)
      } catch {
        if (!cancelled) setAvatarToken("")
      }
    })()
    return () => {
      cancelled = true
    }
  }, [apiBase, avatarUrl])

  const avatarSrc = useMemo(() => {
    if (!avatarUrl) return undefined
    if (!avatarToken) return undefined
    // Always go through backend so Google avatars don't 429 in the browser.
    return `${apiBase}/api/me/avatar?token=${encodeURIComponent(avatarToken)}&v=${encodeURIComponent(avatarUrl)}`
  }, [apiBase, avatarToken, avatarUrl])

  return (
    <header className="h-14 border-b border-border bg-background flex items-center justify-between px-3 sm:px-6">
      <div className="flex items-center gap-4">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="md:hidden"
          onClick={onOpenSidebar}
          aria-label="Open sidebar"
        >
          <Menu className="w-5 h-5" />
        </Button>
        {!isBuilderTab ? (
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search workflows, executions..."
              className="w-[10.5rem] sm:w-80 pl-9 bg-secondary border-0"
            />
          </div>
        ) : null}
      </div>

      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
        >
          <Sun className="h-4 w-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
          <Moon className="absolute h-4 w-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
          <span className="sr-only">Toggle theme</span>
        </Button>

        <Button
          variant="ghost"
          size="icon"
          className="relative"
          onClick={() => router.push("/settings?tab=notifications")}
        >
          <Bell className="w-4 h-4" />
          {wantsDot && hasUnread ? (
            <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-destructive rounded-full" />
          ) : null}
          <span className="sr-only">Notifications</span>
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="rounded-full">
              <Avatar className="h-8 w-8">
                {avatarSrc ? <AvatarImage src={avatarSrc} alt="Avatar" /> : null}
                <AvatarFallback className="bg-muted text-muted-foreground text-xs">
                  {initials || "U"}
                </AvatarFallback>
              </Avatar>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuLabel>My Account</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem>
              <User className="w-4 h-4 mr-2" />
              Profile
            </DropdownMenuItem>
            <DropdownMenuItem>Settings</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={async () => {
                try {
                  await fetch(`${apiBase}/api/auth/logout`, { method: "GET", credentials: "include" })
                } catch {
                  // still clear client session
                }
                // Clear cached session immediately — otherwise /login redirects back to "/" and RBAC tabs stay stale.
                queryClient.setQueryData(["me"], { user: null })
                router.replace("/login")
              }}
            >
              Log out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
