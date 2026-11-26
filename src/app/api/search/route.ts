import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, ok } from '@/lib/noema/api'
import { searchKnowledge } from '@/lib/noema/retrieval'
import { db } from '@/lib/db'

export async function GET(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const url = new URL(req.url)
    const q = url.searchParams.get('q')?.trim() ?? ''
    const workspaceId = url.searchParams.get('workspaceId') ?? auth.activeWorkspaceId
    const projectId = url.searchParams.get('projectId')
    await requireWorkspaceAccess(workspaceId, auth.userId)
    if (!q) return ok({ results: [] })

    const results = await searchKnowledge(q, {
      workspaceId,
      userId: auth.userId,
      projectId: projectId || null,
      limit: 15,
    })

    // Persist search history only when the user opted in.
    const prefs = await db.userPreference.findUnique({ where: { userId: auth.userId } })
    if (prefs?.saveSearchHistory) {
      await db.activityEvent
        .create({
          data: {
            workspaceId,
            actorId: auth.userId,
            type: 'search',
            entityType: 'search',
            entityId: 'adhoc',
            summary: `Searched for “${q.slice(0, 80)}”`,
          },
        })
        .catch(() => undefined)
    }

    return ok({ results })
  })
}
