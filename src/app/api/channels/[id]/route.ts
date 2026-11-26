// Single chat channel — rename / set topic (PATCH) and soft-archive (DELETE).
// Both handlers verify workspace access via the channel's own workspaceId.
import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { logActivity } from '@/lib/noema/ingest'

const MAX_NAME = 60
const MAX_TOPIC = 200

interface Params {
  params: Promise<{ id: string }>
}

export async function PATCH(req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const channel = await db.chatChannel.findUnique({ where: { id } })
    if (!channel || channel.archivedAt) return fail('Channel not found.', 404)
    await requireWorkspaceAccess(channel.workspaceId, auth.userId)

    const body = await readJSON<{ name?: string; topic?: string }>(req)
    const data: { name?: string; topic?: string | null } = {}

    if (body.name !== undefined) {
      const name = body.name.trim()
      if (!name || name.length > MAX_NAME) {
        return fail(`Channel name must be 1-${MAX_NAME} characters.`)
      }
      data.name = name
    }
    if (body.topic !== undefined) {
      const topic = body.topic.trim()
      if (topic.length > MAX_TOPIC) {
        return fail(`Channel topic must be ${MAX_TOPIC} characters or fewer.`)
      }
      data.topic = topic || null
    }
    if (data.name === undefined && data.topic === undefined) {
      return fail('Nothing to update.')
    }

    const updated = await db.chatChannel.update({ where: { id }, data })
    await logActivity(
      channel.workspaceId,
      auth.userId,
      'team',
      'chat_channel',
      id,
      `Updated channel #${updated.name}`
    )
    return ok({ ok: true })
  })
}

export async function DELETE(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const channel = await db.chatChannel.findUnique({ where: { id } })
    if (!channel || channel.archivedAt) return fail('Channel not found.', 404)
    await requireWorkspaceAccess(channel.workspaceId, auth.userId)

    // Soft delete — archived channels disappear from listings but keep their
    // message history for the workspace memory.
    await db.chatChannel.update({ where: { id }, data: { archivedAt: new Date() } })
    await logActivity(
      channel.workspaceId,
      auth.userId,
      'team',
      'chat_channel',
      id,
      `Archived channel #${channel.name}`
    )
    return ok({ ok: true })
  })
}
