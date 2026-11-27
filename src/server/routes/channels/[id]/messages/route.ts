// Channel messages — the chat transcript.
// GET  /api/channels/:id/messages      → { messages: [{ id, userId, authorName, authorColor, body, createdAt }] }
// POST /api/channels/:id/messages {body} → { message: { …same shape as one GET item } }
import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'

const MESSAGE_LIMIT = 200
const MAX_BODY = 2000

// Gold-family fallback palette — used only for authors whose user row no
// longer exists (e.g. removed members keep their messages in workspace memory).
const FALLBACK_COLORS = ['#d4a017', '#8a6a00', '#b8860b', '#c9971a', '#a07800']

/** Stable pseudo-random color from a name hash — same name, same color. */
function stableColor(seed: string): string {
  let hash = 0
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0
  }
  return FALLBACK_COLORS[Math.abs(hash) % FALLBACK_COLORS.length]
}

interface Author {
  id: string
  name: string | null
  email: string
  avatarColor: string | null
}

/** Serialize one message with its resolved author fields. */
function serializeMessage(
  message: { id: string; channelId: string; userId: string; body: string; createdAt: Date },
  authors: Map<string, Author>
) {
  const author = authors.get(message.userId)
  const authorName = author ? author.name ?? author.email : 'Former member'
  const authorColor = author?.avatarColor || stableColor(authorName)
  return {
    id: message.id,
    userId: message.userId,
    authorName,
    authorColor,
    body: message.body,
    createdAt: message.createdAt,
  }
}

interface Params {
  params: Promise<{ id: string }>
}

export async function GET(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const channel = await db.chatChannel.findUnique({ where: { id } })
    if (!channel || channel.archivedAt) return fail('Channel not found.', 404)
    await requireWorkspaceAccess(channel.workspaceId, auth.userId)

    // Latest MESSAGE_LIMIT messages, chronological order: query desc, then reverse.
    const latest = await db.chatMessage.findMany({
      where: { channelId: id },
      orderBy: { createdAt: 'desc' },
      take: MESSAGE_LIMIT,
    })
    const messages = latest.reverse()

    const userIds = [...new Set(messages.map((m) => m.userId))]
    const users = userIds.length
      ? await db.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, name: true, email: true, avatarColor: true },
        })
      : []
    const authors = new Map(users.map((u) => [u.id, u]))

    return ok({ messages: messages.map((m) => serializeMessage(m, authors)) })
  })
}

export async function POST(req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const channel = await db.chatChannel.findUnique({ where: { id } })
    if (!channel || channel.archivedAt) return fail('Channel not found.', 404)
    await requireWorkspaceAccess(channel.workspaceId, auth.userId)

    const payload = await readJSON<{ body?: string }>(req)
    const body = (payload.body ?? '').trim()
    if (!body || body.length > MAX_BODY) {
      return fail(`Message must be 1-${MAX_BODY} characters.`)
    }

    const message = await db.chatMessage.create({
      data: { channelId: id, userId: auth.userId, body },
    })

    const me = await db.user.findUnique({
      where: { id: auth.userId },
      select: { id: true, name: true, email: true, avatarColor: true },
    })
    const authors = new Map<string, Author>()
    if (me) authors.set(me.id, me)

    const serialized = serializeMessage(message, authors)

    // Fan out through the realtime chat service when one is deployed
    // (CHAT_SERVICE_URL). Fire-and-forget — clients that miss the socket
    // event reconcile via polling.
    const chatService = process.env.CHAT_SERVICE_URL
    if (chatService) {
      void fetch(`${chatService.replace(/\/+$/, '')}/broadcast`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(process.env.CHAT_SERVICE_TOKEN
            ? { 'x-chat-token': process.env.CHAT_SERVICE_TOKEN }
            : {}),
        },
        body: JSON.stringify({ channelId: id, message: serialized }),
        signal: AbortSignal.timeout(4000),
      }).catch(() => undefined)
    }

    return ok({ message: serialized })
  })
}
