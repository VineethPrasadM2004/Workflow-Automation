"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useMe } from "@/hooks/use-me"

const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:3002").replace(/\/$/, "")

export default function LoginPage() {
  const router = useRouter()
  const { data, isLoading } = useMe()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (isLoading) return
    if (data?.user) router.replace("/")
  }, [data?.user, isLoading, router])

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Sign in</CardTitle>
          <CardDescription>Engineer uses Google OAuth. Admin/FinOps use email + password.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-6">
            <div className="space-y-3">
              <Button
                className="w-full"
                onClick={() => {
                  const next = encodeURIComponent("/")
                  window.location.href = `${API_BASE}/api/auth/google/start?next=${next}`
                }}
                disabled={isLoading || busy}
              >
                Continue with Google (Engineer)
              </Button>
            </div>

            <div className="border-t border-border pt-5 space-y-4">
              <div className="space-y-2">
                <Label htmlFor="login-email">Email</Label>
                <Input
                  id="login-email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@flowops.local"
                  autoComplete="username"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="login-password">Password</Label>
                <Input
                  id="login-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                />
              </div>
              {err ? <p className="text-sm text-destructive">{err}</p> : null}
              <Button
                className="w-full"
                variant="outline"
                disabled={busy || isLoading || !email.trim() || !password}
                onClick={async () => {
                  setBusy(true)
                  setErr(null)
                  try {
                    const res = await fetch(`${API_BASE}/api/auth/password/login`, {
                      method: "POST",
                      credentials: "include",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ email, password }),
                    })
                    if (!res.ok) {
                      const j = (await res.json().catch(() => null)) as any
                      throw new Error(j?.message || j?.error || "Login failed")
                    }
                    router.replace("/")
                  } catch (e) {
                    setErr((e as Error)?.message ?? "Login failed")
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                Sign in (Admin / FinOps)
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

