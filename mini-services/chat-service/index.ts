// Noema chat service — a tiny independent socket.io mini-service that adds
// real-time presence and message fan-out on top of the Next.js REST API.
//
// Responsibilities:
//   - 'chat:join'  { channelId }           → join room `ch:<channelId>` and
//                                            broadcast 'chat:presence' {channelId, count}
//   - 'chat:send'  { channelId, body }     → persist via the Next.js REST API
//                                            (server-to-server fetch to NEXT_API_ORIGIN,
//                                            forwarding the caller's session cookie),
//                                            then broadcast 'chat:message' {channelId, message}
//                                            to the room — or 'chat:error' {channelId, error}
//                                            back to the sender only.
//   - 'chat:leave' { channelId }           → leave room.
//   - HTTP POST /broadcast {channelId, message} → server-to-server fan-out used
//     by the Next.js messages route (CHAT_SERVICE_URL) after it persists a
//     message via REST. Optional shared-secret check via CHAT_SERVICE_TOKEN
//     (header: x-chat-token).
//
// The frontend never hardcodes this port: it connects through the reverse
// proxy with io('/socket.io?XTransformPort=3003', { transports: ['websocket','polling'] })
// in the sandbox, or directly to the deployed chat service via
// NEXT_PUBLIC_REALTIME_URL (e.g. https://noema-chat.onrender.com). The only
// internal address below is the server-to-server call to the Next.js API,
// which is allowed.

import { createServer, IncomingMessage, ServerResponse } from 'http'
import { Server } from 'socket.io'

const PORT = Number(process.env.PORT ?? 3003)
const NEXT_API_ORIGIN = (process.env.NEXT_API_ORIGIN ?? 'http://127.0.0.1:3000').replace(/\/+$/, '')
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN ?? '*'
const CHAT_SERVICE_TOKEN = process.env.CHAT_SERVICE_TOKEN ?? ''
const SESSION_COOKIE = 'noema_session'

interface ChatJoinPayload {
  channelId?: string
}

interface ChatSendPayload {
  channelId?: string
  body?: string
}

interface ChatMessage {
  id: string
  userId: string
  authorName: string
  authorColor: string
  body: string
  createdAt: string
}

/** Parse one cookie value from a raw `cookie` header (simple string parse). */
function parseCookie(header: string | undefined, name: string): string | null {
  if (!header) return null
  for (const part of header.split(';')) {
    const eq = part.indexOf('=')
    if (eq < 0) continue
    if (part.slice(0, eq).trim() === name) {
      const value = part.slice(eq + 1).trim()
      return value.length ? value : null
    }
  }
  return null
}

/** Handle the server-to-server broadcast endpoint (POST /broadcast). */
function handleBroadcast(req: IncomingMessage, res: ServerResponse): void {
  const url = (req.url ?? '/').split('?')[0].replace(/\/+$/, '')

  // Liveness probe for platform health checks / keep-alive pings.
  if (req.method === 'GET' && (url === '/health' || url === '' || url === '/')) {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: true, service: 'noema-chat-service' }))
    return
  }

  if (req.method !== 'POST' || !url.endsWith('/broadcast')) {
    res.writeHead(404, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error: 'Not found.' }))
    return
  }
  if (CHAT_SERVICE_TOKEN) {
    const token = req.headers['x-chat-token']
    if (token !== CHAT_SERVICE_TOKEN) {
      res.writeHead(401, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: 'Invalid chat service token.' }))
      return
    }
  }
  let raw = ''
  req.on('data', (chunk) => {
    raw += chunk
    if (raw.length > 512 * 1024) req.destroy()
  })
  req.on('end', () => {
    try {
      const payload = JSON.parse(raw || '{}') as {
        channelId?: unknown
        message?: unknown
      }
      const channelId = typeof payload.channelId === 'string' ? payload.channelId : null
      const message = payload.message ?? null
      if (!channelId || !message) {
        res.writeHead(400, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: 'channelId and message are required.' }))
        return
      }
      io.to(`ch:${channelId}`).emit('chat:message', { channelId, message })
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ ok: true }))
    } catch {
      res.writeHead(400, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: 'Invalid JSON body.' }))
    }
  })
}

const httpServer = createServer(handleBroadcast)
const io = new Server(httpServer, {
  // The standard socket.io path. The sandbox gateway routes on the
  // XTransformPort query, so the path is irrelevant to it; keeping the
  // default lets /health and /broadcast serve plain HTTP on the same port.
  path: process.env.SOCKET_PATH ?? '/socket.io',
  cors: {
    origin: ALLOWED_ORIGIN === '*' ? true : ALLOWED_ORIGIN.split(',').map((o) => o.trim()),
    methods: ['GET', 'POST'],
  },
  pingTimeout: 60000,
  pingInterval: 25000,
})

/** Number of sockets currently in a channel room (optionally ignoring one). */
function presenceCount(channelId: string, exclude?: string): number {
  const room = io.sockets.adapter.rooms.get(`ch:${channelId}`)
  if (!room) return 0
  return exclude && room.has(exclude) ? room.size - 1 : room.size
}

/** Broadcast the current presence for a channel to everyone inside it. */
function broadcastPresence(channelId: string, exclude?: string): void {
  io.to(`ch:${channelId}`).emit('chat:presence', {
    channelId,
    count: presenceCount(channelId, exclude),
  })
}

io.on('connection', (socket) => {
  // Identify the caller: session cookie, or a `token` supplied in the
  // handshake auth payload as a fallback.
  const rawCookieHeader = socket.request.headers.cookie
  const rawCookie = typeof rawCookieHeader === 'string' ? rawCookieHeader : ''
  const cookieToken = parseCookie(rawCookie, SESSION_COOKIE)
  const authPayload = socket.handshake.auth as Record<string, unknown> | undefined
  const fallbackToken = typeof authPayload?.token === 'string' ? authPayload.token : null

  // The header we forward to the Next.js API for persistence.
  const forwardingCookie =
    cookieToken !== null ? rawCookie : fallbackToken ? `${SESSION_COOKIE}=${fallbackToken}` : rawCookie

  const joined = new Set<string>()

  socket.on('chat:join', (payload: ChatJoinPayload) => {
    const channelId = payload?.channelId
    if (typeof channelId !== 'string' || !channelId) return
    joined.add(channelId)
    socket.join(`ch:${channelId}`)
    broadcastPresence(channelId)
    console.log(`[chat] ${socket.id} joined ch:${channelId} (${presenceCount(channelId)} present)`)
  })

  socket.on('chat:send', (payload: ChatSendPayload) => {
    const channelId = payload?.channelId
    const body = typeof payload?.body === 'string' ? payload.body.trim() : ''
    if (typeof channelId !== 'string' || !channelId) {
      socket.emit('chat:error', { channelId: null, error: 'Missing channelId.' })
      return
    }
    if (!body || body.length > 2000) {
      socket.emit('chat:error', { channelId, error: 'Message must be 1-2000 characters.' })
      return
    }

    // Persist through the Next.js API so auth, workspace access and the
    // activity log stay the single source of truth.
    void (async () => {
      try {
        const res = await fetch(`${NEXT_API_ORIGIN}/api/channels/${channelId}/messages`, {
          method: 'POST',
          headers: {
            cookie: forwardingCookie,
            'content-type': 'application/json',
          },
          body: JSON.stringify({ body }),
        })
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string }
          socket.emit('chat:error', {
            channelId,
            error: data.error ?? 'The message was rejected by the workspace.',
          })
          return
        }
        const data = (await res.json()) as { message?: ChatMessage }
        if (!data.message) {
          socket.emit('chat:error', { channelId, error: 'Malformed response from the workspace API.' })
          return
        }
        io.to(`ch:${channelId}`).emit('chat:message', { channelId, message: data.message })
      } catch {
        socket.emit('chat:error', {
          channelId,
          error: 'The chat service could not reach the workspace API.',
        })
      }
    })()
  })

  socket.on('chat:leave', (payload: ChatJoinPayload) => {
    const channelId = payload?.channelId
    if (typeof channelId !== 'string' || !channelId) return
    joined.delete(channelId)
    socket.leave(`ch:${channelId}`)
    broadcastPresence(channelId)
  })

  socket.on('disconnect', () => {
    for (const channelId of joined) {
      // The adapter may still count this socket for an instant — exclude it.
      broadcastPresence(channelId, socket.id)
    }
    joined.clear()
  })

  socket.on('error', (error: unknown) => {
    console.error(`[chat] socket error (${socket.id}):`, error)
  })
})

httpServer.listen(PORT, () => {
  console.log(`[noema-chat-service] listening on port ${PORT}`)
})

function shutdown(signal: string): void {
  console.log(`[noema-chat-service] received ${signal}, shutting down…`)
  io.close(() => {
    httpServer.close(() => {
      process.exit(0)
    })
  })
  // Hard stop if close handlers stall.
  setTimeout(() => process.exit(0), 3000).unref()
}

process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
