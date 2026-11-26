// Bulk task actions — complete, reopen, move (status), delete, restore.
import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { logActivity } from '@/lib/noema/ingest'

const TASK_STATUSES = ['todo', 'in_progress', 'review', 'done']

export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const body = await readJSON<{
      workspaceId?: string
      ids?: string[]
      action?: 'complete' | 'reopen' | 'move' | 'delete' | 'restore' | 'setPriority' | 'setProject'
      status?: string
      priority?: string
      projectId?: string | null
    }>(req)
    const workspaceId = body.workspaceId ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const ids = Array.isArray(body.ids) ? body.ids.filter((i) => typeof i === 'string') : []
    if (ids.length === 0) return fail('No tasks selected.')
    if (ids.length > 200) return fail('Too many tasks selected (max 200).')

    // Only touch tasks that belong to this workspace.
    const tasks = await db.task.findMany({
      where: { id: { in: ids }, workspaceId },
      select: { id: true, title: true, status: true },
    })
    if (tasks.length === 0) return fail('Tasks not found.', 404)
    const validIds = tasks.map((t) => t.id)

    const now = new Date()
    switch (body.action) {
      case 'complete':
        await db.task.updateMany({
          where: { id: { in: validIds } },
          data: { status: 'done', completedAt: now },
        })
        break
      case 'reopen':
        await db.task.updateMany({
          where: { id: { in: validIds } },
          data: { status: 'todo', completedAt: null },
        })
        break
      case 'move': {
        if (!TASK_STATUSES.includes(body.status ?? '')) return fail('Invalid status.')
        await db.task.updateMany({
          where: { id: { in: validIds } },
          data: { status: body.status!, completedAt: body.status === 'done' ? now : null },
        })
        break
      }
      case 'setPriority': {
        if (!['urgent', 'high', 'normal', 'low'].includes(body.priority ?? ''))
          return fail('Invalid priority.')
        await db.task.updateMany({
          where: { id: { in: validIds } },
          data: { priority: body.priority! },
        })
        break
      }
      case 'setProject': {
        if (body.projectId) {
          const project = await db.project.findFirst({
            where: { id: body.projectId, workspaceId },
          })
          if (!project) return fail('Project not found in this workspace.')
        }
        await db.task.updateMany({
          where: { id: { in: validIds } },
          data: { projectId: body.projectId ?? null },
        })
        break
      }
      case 'delete':
        await db.task.updateMany({
          where: { id: { in: validIds } },
          data: { deletedAt: now },
        })
        break
      case 'restore':
        await db.task.updateMany({
          where: { id: { in: validIds } },
          data: { deletedAt: null },
        })
        break
      default:
        return fail('Unknown bulk action.')
    }

    const verb =
      body.action === 'complete'
        ? 'Completed'
        : body.action === 'delete'
          ? 'Moved to trash'
          : body.action === 'restore'
            ? 'Restored'
            : 'Updated'
    await logActivity(
      workspaceId,
      auth.userId,
      body.action === 'delete' ? 'trash' : 'edit',
      'task',
      validIds[0],
      `${verb} ${validIds.length} task${validIds.length === 1 ? '' : 's'}`
    )

    return ok({ updated: validIds.length })
  })
}
