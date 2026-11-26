import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, ok } from '@/lib/noema/api'
import { safeJSON } from '@/lib/noema/retrieval'

/** Items in trash. Retention: items are kept until permanently deleted. */
export async function GET(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const url = new URL(req.url)
    const workspaceId = url.searchParams.get('workspaceId') ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const items = await db.knowledgeItem.findMany({
      where: { workspaceId, deletedAt: { not: null } },
      orderBy: { deletedAt: 'desc' },
      take: 100,
    })
    return ok({
      items: items.map((i) => ({
        id: i.id,
        title: i.title,
        contentType: i.contentType,
        topics: safeJSON<string[]>(i.topics) ?? [],
        deletedAt: i.deletedAt,
      })),
    })
  })
}
