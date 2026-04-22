"use client"

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { useMe } from "@/hooks/use-me"
import { useQueryClient } from "@tanstack/react-query"
import { Bell, Save, Trash2, Upload, User } from "lucide-react"
import { useMemo, useRef, useState, useEffect } from "react"
import { toast } from "sonner"
import { usePathname, useRouter, useSearchParams } from "next/navigation"

const API_BASE = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:3002").replace(/\/$/, "")

export function SettingsPageClient() {
  const qc = useQueryClient()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { data } = useMe()
  const me = data?.user ?? null

  const [name, setName] = useState("")
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement | null>(null)

  // Notifications
  const [adminUserQuery, setAdminUserQuery] = useState("")
  const [adminUserRole, setAdminUserRole] = useState<"engineer" | "finops_analyst">("engineer")
  const [adminUserResults, setAdminUserResults] = useState<
    Array<{ id: string; email: string; name: string | null; role: string }>
  >([])
  const [adminRecipientId, setAdminRecipientId] = useState<string>("")
  const [adminMessage, setAdminMessage] = useState("")
  const [adminSending, setAdminSending] = useState(false)
  const [inboxItems, setInboxItems] = useState<Array<{ id: string; message: string; createdAt: string; readAt: string | null }>>([])
  const [inboxLoading, setInboxLoading] = useState(false)
  const wsRef = useRef<WebSocket | null>(null)
  const [tab, setTab] = useState<"profile" | "notifications">("profile")

  useEffect(() => {
    const t = searchParams.get("tab")
    if (t === "notifications") setTab("notifications")
    else setTab("profile")
  }, [searchParams])

  useEffect(() => {
    setName(me?.name ?? "")
  }, [me?.name])

  const initials = useMemo(() => {
    const src = (me?.name ?? me?.email ?? "").trim()
    if (!src) return "?"
    const parts = src.split(/\s+/).filter(Boolean)
    const a = parts[0]?.[0] ?? "?"
    const b = (parts.length > 1 ? parts[parts.length - 1]?.[0] : parts[0]?.[1]) ?? ""
    return (a + b).toUpperCase()
  }, [me?.name, me?.email])

  const avatarSrc = useMemo(() => {
    if (!me) return undefined
    if (me.avatarUrl && me.avatarUrl.startsWith("s3key:")) return undefined
    return me.avatarUrl ?? undefined
  }, [me])

  const [avatarToken, setAvatarToken] = useState<string>("")
  useEffect(() => {
    let cancelled = false
    const needsToken = !!me?.avatarUrl
    if (!me || !needsToken) {
      setAvatarToken("")
      return
    }
    ;(async () => {
      try {
        const res = await fetch(`${API_BASE}/api/ws/token`, { credentials: "include" })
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
  }, [me?.id, me?.avatarUrl])

  const avatarSrcAuthed = useMemo(() => {
    if (!me?.avatarUrl) return avatarSrc
    if (!avatarToken) return undefined
    return `${API_BASE}/api/me/avatar?token=${encodeURIComponent(avatarToken)}&v=${encodeURIComponent(me.avatarUrl)}`
  }, [me?.avatarUrl, avatarToken, avatarSrc])

  const canSave = useMemo(() => {
    if (!me) return false
    const next = name.trim()
    const prev = (me.name ?? "").trim()
    return next !== prev && !saving && !uploading
  }, [me, name, saving, uploading])

  const isAdmin = me?.role === "admin"

  useEffect(() => {
    if (!me) return
    if (!canSave) return
    const t = window.setTimeout(() => {
      void saveProfile()
    }, 900)
    return () => window.clearTimeout(t)
  }, [me, canSave, name])

  useEffect(() => {
    if (!me) return
    if (!isAdmin) return
    const q = adminUserQuery.trim()
    const t = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `${API_BASE}/api/admin/users?role=${encodeURIComponent(adminUserRole)}&q=${encodeURIComponent(q)}`,
          { credentials: "include" }
        )
        if (!res.ok) return
        const j = (await res.json()) as { data?: { users?: any[] } }
        setAdminUserResults((j.data?.users ?? []) as any)
      } catch {
        // ignore
      }
    }, 350)
    return () => window.clearTimeout(t)
  }, [me?.id, isAdmin, adminUserQuery, adminUserRole])

  async function loadInbox() {
    if (!me) return
    setInboxLoading(true)
    try {
      const res = await fetch(`${API_BASE}/api/me/notifications`, { credentials: "include" })
      if (!res.ok) throw new Error(await res.text().catch(() => "Failed to load notifications"))
      const j = (await res.json()) as { data?: { items?: any[] } }
      setInboxItems((j.data?.items ?? []) as any)
      await qc.invalidateQueries({ queryKey: ["notifications", "unreadCount"] })
    } catch (e) {
      toast.error("Failed to load notifications", { description: e instanceof Error ? e.message : undefined })
    } finally {
      setInboxLoading(false)
    }
  }

  useEffect(() => {
    if (!me) return
    void loadInbox()
  }, [me?.id])

  useEffect(() => {
    if (!me) return
    if (isAdmin) return

    let closed = false
    const connect = async () => {
      try {
        const res = await fetch(`${API_BASE}/api/ws/token`, { credentials: "include" })
        if (!res.ok) return
        const j = (await res.json()) as { data?: { token?: string } }
        const token = j.data?.token ?? ""
        if (!token) return

        const wsBase = API_BASE.replace(/^http/, "ws")
        const wsUrl = `${wsBase}/ws/notifications?token=${encodeURIComponent(token)}`
        const ws = new WebSocket(wsUrl)
        wsRef.current = ws

        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(String(ev.data ?? "{}")) as any
            if (msg?.type === "notification.created" && msg?.notification?.id) {
              const n = msg.notification as { id: string; message: string; createdAt: string; readAt: string | null }
              setInboxItems((prev) => [n, ...prev.filter((x) => x.id !== n.id)])
              toast.message("New notification", { description: n.message })
              void qc.invalidateQueries({ queryKey: ["notifications", "unreadCount"] })
            }
          } catch {
            // ignore
          }
        }

        ws.onclose = () => {
          if (closed) return
          window.setTimeout(() => void connect(), 1500)
        }
      } catch {
        if (closed) return
        window.setTimeout(() => void connect(), 1500)
      }
    }

    void connect()
    return () => {
      closed = true
      try {
        wsRef.current?.close()
      } catch {}
      wsRef.current = null
    }
  }, [me?.id, isAdmin])

  async function sendAdminNotification() {
    if (!me || !isAdmin) return
    const recipientUserId = adminRecipientId.trim()
    const message = adminMessage.trim()
    if (!recipientUserId || !message) return
    setAdminSending(true)
    try {
      const res = await fetch(`${API_BASE}/api/admin/notifications`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recipientUserId, message }),
      })
      if (!res.ok) throw new Error(await res.text().catch(() => "Failed to send"))
      toast.success("Notification sent")
      setAdminMessage("")
    } catch (e) {
      toast.error("Failed to send notification", { description: e instanceof Error ? e.message : undefined })
    } finally {
      setAdminSending(false)
    }
  }

  async function markRead(id: string) {
    if (!me) return
    try {
      const res = await fetch(`${API_BASE}/api/me/notifications/${encodeURIComponent(id)}/read`, {
        method: "POST",
        credentials: "include",
      })
      if (!res.ok) throw new Error(await res.text().catch(() => "Failed"))
      setInboxItems((prev) => prev.map((x) => (x.id === id ? { ...x, readAt: new Date().toISOString() } : x)))
      await qc.invalidateQueries({ queryKey: ["notifications", "unreadCount"] })
    } catch (e) {
      toast.error("Failed to mark read", { description: e instanceof Error ? e.message : undefined })
    }
  }

  async function saveProfile() {
    if (!me) return
    setSaving(true)
    try {
      const res = await fetch(`${API_BASE}/api/me/profile`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() || null }),
      })
      if (!res.ok) {
        const msg = await res.text().catch(() => "")
        throw new Error(msg || "Failed to update profile")
      }
      await qc.invalidateQueries({ queryKey: ["me"] })
      toast.success("Profile updated")
    } catch (e) {
      toast.error("Failed to update profile", { description: e instanceof Error ? e.message : undefined })
    } finally {
      setSaving(false)
    }
  }

  async function uploadAvatar(file: File) {
    if (!me) return
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Avatar too large", { description: "Max avatar size is 2MB." })
      return
    }
    setUploading(true)
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => {
          const out = String(reader.result ?? "")
          const comma = out.indexOf(",")
          if (comma === -1) return reject(new Error("Invalid data URL"))
          resolve(out.slice(comma + 1))
        }
        reader.onerror = () => reject(new Error("Failed to read file"))
        reader.readAsDataURL(file)
      })

      const res = await fetch(`${API_BASE}/api/me/avatar`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contentType: file.type || "image/jpeg", dataBase64: base64 }),
      })
      if (!res.ok) {
        const msg = await res.text().catch(() => "")
        throw new Error(msg || "Failed to upload avatar")
      }
      await qc.invalidateQueries({ queryKey: ["me"] })
      toast.success("Avatar updated")
    } catch (e) {
      toast.error("Failed to upload avatar", { description: e instanceof Error ? e.message : undefined })
    } finally {
      setUploading(false)
    }
  }

  async function removeAvatar() {
    if (!me) return
    setUploading(true)
    try {
      const res = await fetch(`${API_BASE}/api/me/avatar`, { method: "DELETE", credentials: "include" })
      if (!res.ok) {
        const msg = await res.text().catch(() => "")
        throw new Error(msg || "Failed to remove avatar")
      }
      await qc.invalidateQueries({ queryKey: ["me"] })
      toast.success("Avatar removed")
    } catch (e) {
      toast.error("Failed to remove avatar", { description: e instanceof Error ? e.message : undefined })
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
          <p className="text-muted-foreground">Manage your account settings and preferences</p>
        </div>

        <Tabs
          value={tab}
          onValueChange={(v) => {
            const next = v === "notifications" ? "notifications" : "profile"
            setTab(next)
            const sp = new URLSearchParams(searchParams.toString())
            sp.set("tab", next)
            router.replace(`${pathname}?${sp.toString()}`)
          }}
          className="space-y-6"
        >
          <TabsList>
            <TabsTrigger value="profile">
              <User className="w-4 h-4 mr-2" />
              Profile
            </TabsTrigger>
            <TabsTrigger value="notifications">
              <Bell className="w-4 h-4 mr-2" />
              Notifications
            </TabsTrigger>
          </TabsList>

          <TabsContent value="profile" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Profile Information</CardTitle>
                <CardDescription>Update your personal information and profile settings</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="flex items-center gap-6">
                  <Avatar className="w-20 h-20">
                    {avatarSrcAuthed ? <AvatarImage src={avatarSrcAuthed} alt="Avatar" /> : null}
                    <AvatarFallback className="text-2xl">{initials}</AvatarFallback>
                  </Avatar>
                  <div className="space-y-2">
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/png,image/jpeg,image/jpg,image/gif,image/webp"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0]
                        if (!f) return
                        try {
                          await uploadAvatar(f)
                        } finally {
                          e.target.value = ""
                        }
                      }}
                    />
                    <Button variant="outline" size="sm" disabled={!me || uploading} onClick={() => fileRef.current?.click()}>
                      <Upload className="w-4 h-4 mr-2" />
                      {uploading ? "Uploading…" : "Change Avatar"}
                    </Button>
                    <Button variant="ghost" size="sm" disabled={!me || uploading || !me.avatarUrl} onClick={removeAvatar}>
                      <Trash2 className="w-4 h-4 mr-2" />
                      Remove
                    </Button>
                    <p className="text-xs text-muted-foreground">JPG, PNG or GIF. Max size 2MB.</p>
                  </div>
                </div>

                <Separator />

                <div className="space-y-2">
                  <Label htmlFor="name">Name</Label>
                  <Input id="name" value={name} onChange={(e) => setName(e.target.value)} />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input id="email" type="email" value={me?.email ?? ""} disabled />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="role">Role</Label>
                  <Input id="role" value={me?.role ?? ""} disabled />
                  <p className="text-xs text-muted-foreground">Contact your administrator to change your role</p>
                </div>

                <div className="flex justify-end">
                  <Button disabled={!canSave} onClick={saveProfile}>
                    <Save className="w-4 h-4 mr-2" />
                    {saving ? "Saving…" : "Save Changes"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="notifications" className="space-y-6">
            {isAdmin ? (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Send notification</CardTitle>
                  <CardDescription>Send an in-app message to an Engineer or FinOps Analyst user.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <Label>Role</Label>
                    <div className="flex gap-2">
                      <Button type="button" variant={adminUserRole === "engineer" ? "default" : "outline"} onClick={() => setAdminUserRole("engineer")}>
                        Engineer
                      </Button>
                      <Button
                        type="button"
                        variant={adminUserRole === "finops_analyst" ? "default" : "outline"}
                        onClick={() => setAdminUserRole("finops_analyst")}
                      >
                        FinOps Analyst
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label>User (search by name/email/id)</Label>
                    <Input value={adminUserQuery} onChange={(e) => setAdminUserQuery(e.target.value)} placeholder="Start typing…" />
                    <div className="border rounded-md max-h-48 overflow-auto">
                      {adminUserResults.length === 0 ? (
                        <div className="p-3 text-sm text-muted-foreground">No users found.</div>
                      ) : (
                        adminUserResults.map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            className={`w-full text-left px-3 py-2 text-sm hover:bg-muted ${adminRecipientId === u.id ? "bg-muted" : ""}`}
                            onClick={() => setAdminRecipientId(u.id)}
                          >
                            <div className="font-medium">{u.name ?? u.email}</div>
                            <div className="text-xs text-muted-foreground">{u.id}</div>
                          </button>
                        ))
                      )}
                    </div>
                    {adminRecipientId ? <p className="text-xs text-muted-foreground">Selected user id: {adminRecipientId}</p> : null}
                  </div>

                  <Separator />

                  <div className="space-y-2">
                    <Label>Message</Label>
                    <Input value={adminMessage} onChange={(e) => setAdminMessage(e.target.value)} placeholder="Type a message to send…" />
                  </div>

                  <div className="flex justify-end">
                    <Button type="button" disabled={!adminRecipientId || !adminMessage.trim() || adminSending} onClick={sendAdminNotification}>
                      {adminSending ? "Sending…" : "Send"}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Your notifications</CardTitle>
                  <CardDescription>Messages sent to you by admins.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex justify-end">
                    <Button type="button" variant="outline" onClick={loadInbox} disabled={inboxLoading}>
                      {inboxLoading ? "Refreshing…" : "Refresh"}
                    </Button>
                  </div>

                  {inboxItems.length === 0 ? (
                    <div className="text-sm text-muted-foreground">No notifications yet.</div>
                  ) : (
                    <div className="space-y-2">
                      {inboxItems.map((n) => (
                        <div key={n.id} className="border rounded-md p-3 flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-sm whitespace-pre-wrap break-words">{n.message}</div>
                            <div className="text-xs text-muted-foreground mt-1">
                              {new Date(n.createdAt).toLocaleString()} {n.readAt ? "• Read" : "• Unread"}
                            </div>
                          </div>
                          {!n.readAt ? (
                            <Button type="button" size="sm" variant="outline" onClick={() => markRead(n.id)}>
                              Mark read
                            </Button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </TabsContent>
        </Tabs>
    </div>
  )
}

