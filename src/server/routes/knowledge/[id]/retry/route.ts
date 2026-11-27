import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok } from '@/lib/noema/api'
import { startIngestion } from '@/lib/noema/ingest'

interface Params { params: Promise<{ id: string }> }

/** Retry a failed processing run (idempotent: chunks are replaced, not duplicated). */
export async function POST(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const item = await db.knowledgeItem.findUnique({ where: { id } })
    if (!item || item.deletedAt) return fail('Knowledge item not found.', 404)
    await requireWorkspaceAccess(item.workspaceId, auth.userId)
    if (item.status === 'processing' || item.status === 'ready') {
      return fail('This item is already processed or currently processing.', 400)
    }
    await db.knowledgeItem.update({
      where: { id },
      data: { status: 'pending', processingError: null, progress: 0 },
    })
    startIngestion(id)
    return ok({ ok: true })
  })
}
