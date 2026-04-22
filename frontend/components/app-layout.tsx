"use client"

import { AppSidebar } from "./app-sidebar"
import { AppHeader } from "./app-header"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { usePathname, useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { cn } from "@/lib/utils"
import { useMe } from "@/hooks/use-me"

interface AppLayoutProps {
  children: React.ReactNode
}

export function AppLayout({ children }: AppLayoutProps) {
  const pathname = usePathname()
  const router = useRouter()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const isBuilder = pathname === "/builder" || pathname?.startsWith("/builder/")
  const { data, isLoading } = useMe()

  // Simple route protection: require session for all pages except /login.
  // Settings is still protected (common tab != public).
  const isLogin = pathname === "/login"
  useEffect(() => {
    if (isLoading) return
    if (!data?.user && !isLogin) router.replace("/login")
  }, [data?.user, isLoading, isLogin, router])
  if (!isLoading && !data?.user && !isLogin) return null

  return (
    <div className="flex h-screen bg-background">
      <div className="hidden md:flex">
        <AppSidebar />
      </div>
      <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
        <SheetContent side="left" className="p-0 w-[18rem] sm:w-[20rem]">
          <SheetHeader>
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            <SheetDescription className="sr-only">Main navigation menu</SheetDescription>
          </SheetHeader>
          <AppSidebar
            className="w-full"
            showCollapse={false}
            onNavigate={() => setSidebarOpen(false)}
          />
        </SheetContent>
      </Sheet>
      <div className="flex-1 flex flex-col overflow-hidden">
        <AppHeader onOpenSidebar={() => setSidebarOpen(true)} />
        <main
          className={cn(
            "flex-1 flex flex-col min-h-0",
            isBuilder ? "p-0" : "p-3 sm:p-4 lg:p-6",
            isBuilder ? "overflow-hidden" : "overflow-auto"
          )}
        >
          {children}
        </main>
      </div>
    </div>
  )
}
