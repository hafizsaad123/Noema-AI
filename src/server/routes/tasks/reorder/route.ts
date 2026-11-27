// Kanban drag-and-drop persistence — one call persists the full new ordering
// of every affected status column. Body: { updates: [{ id, status?, order? }] }
import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'

const TASK_STATUSES = ['todo', 'in_progress', 'review', 'done']

export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const body = await readJSON<{
      workspaceId?: string
      updates?: { id: string; status?: string; order?: number }[]
    }>(req)
    const workspaceId = body.workspaceId ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const updates = (body.updates ?? []).filter(
      (u) => u && typeof u.id === 'string' && Number.isFinite(u.order)
    )
    if (updates.length === 0) return fail('No updates provided.')
    if (updates.length > 300) return fail('Too many updates (max 300).')

    const ids = updates.map((u) => u.id)
    const tasks = await db.task.findMany({
      where: { id: { in: ids }, workspaceId },
      select: { id: true },
    })
    const valid = new Set(tasks.map((t) => t.id))

    const now = new Date()
    await db.$transaction(
      updates
        .filter((u) => valid.has(u.id))
        .map((u) => {
          const status = TASK_STATUSES.includes(u.status ?? '') ? u.status : undefined
          return db.task.update({
            where: { id: u.id },
            data: {
              order: Math.trunc(u.order as number),
              ...(status ? { status, completedAt: status === 'done' ? now : null } : {}),
            },
            select: { id: true },
          })
        })
    )

    return ok({ updated: valid.size })
  })
}
