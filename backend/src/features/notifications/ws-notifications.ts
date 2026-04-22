import type WebSocket from "ws"

type WsMessage =
  | { type: "notification.created"; notification: { id: string; message: string; createdAt: string; readAt: string | null } }

const socketsByUserId = new Map<string, Set<WebSocket>>()

export function registerUserSocket(userId: string, socket: WebSocket) {
  const set = socketsByUserId.get(userId) ?? new Set<WebSocket>()
  set.add(socket)
  socketsByUserId.set(userId, set)

  const cleanup = () => {
    const cur = socketsByUserId.get(userId)
    if (!cur) return
    cur.delete(socket)
    if (cur.size === 0) socketsByUserId.delete(userId)
  }

  socket.on("close", cleanup)
  socket.on("error", cleanup)
}

export function pushNotificationToUser(userId: string, payload: WsMessage) {
  const set = socketsByUserId.get(userId)
  if (!set || set.size === 0) return
  const msg = JSON.stringify(payload)
  for (const socket of set) {
    try {
      socket.send(msg)
    } catch {
      // ignore; close handler will clean up
    }
  }
}

