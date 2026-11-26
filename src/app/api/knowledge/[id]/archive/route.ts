import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'

interface Params { params: Promise<{ id: string }> }

/** Archive or unarchive an item. */
export async function POST(req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const { archived } = await readJSON<{ archived?: boolean }>(req).catch(() => ({ archived: true }))
    const item = await db.knowledgeItem.findUnique({ where: { id } })
    if (!item || item.deletedAt) return fail('Knowledge item not found.', 404)
    await requireWorkspaceAccess(item.workspaceId, auth.userId)
    await db.knowledgeItem.update({
      where: { id },
      data: { archivedAt: archived === false ? null : new Date() },
    })
    return ok({ ok: true })
  })
}
