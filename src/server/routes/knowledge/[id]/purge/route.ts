import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok } from '@/lib/noema/api'

interface Params { params: Promise<{ id: string }> }

/** Permanently delete an item, its chunks, and any stored file. */
export async function POST(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const item = await db.knowledgeItem.findUnique({ where: { id } })
    if (!item) return fail('Knowledge item not found.', 404)
    await requireWorkspaceAccess(item.workspaceId, auth.userId)
    if (!item.deletedAt) {
      return fail('Move the item to trash before permanently deleting it.', 400)
    }
    if (item.filePath) {
      const { deleteUpload } = await import('@/lib/noema/uploads')
      await deleteUpload(item.filePath)
    }
    await db.knowledgeItem.delete({ where: { id } })
    return ok({ ok: true })
  })
}
