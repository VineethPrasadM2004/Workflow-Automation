import { env } from "../../env.js"

export type GoogleUserInfo = {
  email: string
  name?: string
  picture?: string
}

function qp(params: Record<string, string>) {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) sp.set(k, v)
  return sp.toString()
}

export function buildGoogleAuthUrl(state: string) {
  return (
    "https://accounts.google.com/o/oauth2/v2/auth?" +
    qp({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: env.GOOGLE_REDIRECT_URL,
      response_type: "code",
      scope: "openid email profile",
      access_type: "offline",
      prompt: "consent",
      state,
    })
  )
}

export async function exchangeCodeForTokens(code: string) {
  const body = new URLSearchParams({
    code,
    client_id: env.GOOGLE_CLIENT_ID,
    client_secret: env.GOOGLE_CLIENT_SECRET,
    redirect_uri: env.GOOGLE_REDIRECT_URL,
    grant_type: "authorization_code",
  })
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  })
  const raw = await res.text()
  if (!res.ok) {
    throw new Error(`Google token exchange failed: ${raw || res.statusText}`)
  }
  return JSON.parse(raw) as { access_token: string; id_token?: string }
}

export async function fetchGoogleUserInfo(accessToken: string): Promise<GoogleUserInfo> {
  const res = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  const raw = await res.text()
  if (!res.ok) throw new Error(`Google userinfo failed: ${raw || res.statusText}`)
  const j = JSON.parse(raw) as any
  return {
    email: String(j.email ?? ""),
    name: typeof j.name === "string" ? j.name : undefined,
    picture: typeof j.picture === "string" ? j.picture : undefined,
  }
}

