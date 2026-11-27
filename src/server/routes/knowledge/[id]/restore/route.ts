import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok } from '@/lib/noema/api'
import { logActivity } from '@/lib/noema/ingest'

interface Params { params: Promise<{ id: string }> }

/** Restore an item from trash. */
export async function POST(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const item = await db.knowledgeItem.findUnique({ where: { id } })
    if (!item) return fail('Knowledge item not found.', 404)
    await requireWorkspaceAccess(item.workspaceId, auth.userId)
    if (!item.deletedAt) return fail('This item is not in the trash.', 400)
    await db.knowledgeItem.update({
      where: { id },
      data: { deletedAt: null, archivedAt: null },
    })
    await logActivity(item.workspaceId, auth.userId, 'capture', 'knowledge', id, `Restored “${item.title}” from trash`)
    return ok({ ok: true })
  })
}
