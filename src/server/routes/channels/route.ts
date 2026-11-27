// Workspace chat channels — list and creation.
// GET  /api/channels            → { channels: [{ id, name, topic, createdAt }] }
// POST /api/channels {name, topic?} → { id }
import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { logActivity } from '@/lib/noema/ingest'

const MAX_NAME = 60
const MAX_TOPIC = 200

export async function GET(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const url = new URL(req.url)
    const workspaceId = url.searchParams.get('workspaceId') ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const channels = await db.chatChannel.findMany({
      where: { workspaceId, archivedAt: null },
      orderBy: { name: 'asc' },
    })
    return ok({
      channels: channels.map((c) => ({
        id: c.id,
        name: c.name,
        topic: c.topic,
        createdAt: c.createdAt,
      })),
    })
  })
}

export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const body = await readJSON<{ workspaceId?: string; name?: string; topic?: string }>(req)
    const workspaceId = body.workspaceId ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const name = (body.name ?? '').trim()
    if (!name || name.length > MAX_NAME) {
      return fail(`Channel name must be 1-${MAX_NAME} characters.`)
    }
    const topic = (body.topic ?? '').trim() || null
    if (topic && topic.length > MAX_TOPIC) {
      return fail(`Channel topic must be ${MAX_TOPIC} characters or fewer.`)
    }

    const channel = await db.chatChannel.create({
      data: { workspaceId, name, topic, createdById: auth.userId },
    })
    await logActivity(
      workspaceId,
      auth.userId,
      'team',
      'chat_channel',
      channel.id,
      `Created channel #${name}`
    )
    return ok({ id: channel.id })
  })
}
