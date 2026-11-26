import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { logActivity } from '@/lib/noema/ingest'

const TASK_STATUSES = ['todo', 'in_progress', 'review', 'done']
const TASK_PRIORITIES = ['urgent', 'high', 'normal', 'low']

const taskSelect = {
  id: true,
  workspaceId: true,
  title: true,
  description: true,
  status: true,
  priority: true,
  dueDate: true,
  assigneeId: true,
  projectId: true,
  source: true,
  sourceType: true,
  sourceId: true,
  order: true,
  completedAt: true,
  createdAt: true,
  updatedAt: true,
  createdById: true,
  project: { select: { id: true, name: true, color: true } },
  assignee: { select: { id: true, name: true, email: true, avatarColor: true } },
}

type Ctx = { params: Promise<{ id: string }> }

export async function GET(_req: Request, ctx: Ctx) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await ctx.params
    const task = await db.task.findUnique({ where: { id }, select: taskSelect })
    if (!task) return fail('Task not found.', 404)
    await requireWorkspaceAccess(task.workspaceId, auth.userId)
    return ok({ task })
  })
}

export async function PATCH(req: Request, ctx: Ctx) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await ctx.params
    const existing = await db.task.findUnique({
      where: { id },
      select: { id: true, workspaceId: true, title: true, status: true },
    })
    if (!existing) return fail('Task not found.', 404)
    const workspaceId = existing.workspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const body = await readJSON<{
      title?: string
      description?: string | null
      status?: string
      priority?: string
      dueDate?: string | null
      assigneeId?: string | null
      projectId?: string | null
      order?: number
      restore?: boolean
    }>(req)

    const data: Record<string, unknown> = {}

    if (body.title !== undefined) {
      const title = body.title.trim()
      if (!title) return fail('Task title cannot be empty.')
      data.title = title.slice(0, 300)
    }
    if (body.description !== undefined) {
      data.description = body.description?.trim() || null
    }
    if (body.priority !== undefined) {
      if (!TASK_PRIORITIES.includes(body.priority)) return fail('Invalid priority.')
      data.priority = body.priority
    }
    if (body.dueDate !== undefined) {
      if (!body.dueDate) data.dueDate = null
      else {
        const parsed = new Date(body.dueDate)
        if (Number.isNaN(parsed.getTime())) return fail('Invalid due date.')
        data.dueDate = parsed
      }
    }
    if (body.assigneeId !== undefined) {
      if (!body.assigneeId) data.assigneeId = null
      else {
        const member = await db.workspaceMember.findFirst({
          where: { workspaceId, userId: body.assigneeId },
        })
        if (!member) return fail('Assignee must be a member of this workspace.')
        data.assigneeId = body.assigneeId
      }
    }
    if (body.projectId !== undefined) {
      if (!body.projectId) data.projectId = null
      else {
        const project = await db.project.findFirst({
          where: { id: body.projectId, workspaceId },
        })
        if (!project) return fail('Project not found in this workspace.')
        data.projectId = body.projectId
      }
    }
    if (body.status !== undefined) {
      if (!TASK_STATUSES.includes(body.status)) return fail('Invalid status.')
      data.status = body.status
      data.completedAt = body.status === 'done' ? new Date() : null
    }
    if (body.order !== undefined && Number.isFinite(body.order)) data.order = body.order
    if (body.restore) data.deletedAt = null

    const task = await db.task.update({ where: { id }, data, select: taskSelect })

    if (body.status !== undefined && body.status !== existing.status) {
      const verb =
        body.status === 'done'
          ? 'Completed'
          : body.status === 'todo'
            ? 'Reopened'
            : `Moved to ${body.status.replace('_', ' ')}`
      await logActivity(workspaceId, auth.userId, 'edit', 'task', task.id, `${verb} task “${task.title.slice(0, 60)}”`)
    }

    return ok({ task })
  })
}

export async function DELETE(_req: Request, ctx: Ctx) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await ctx.params
    const existing = await db.task.findUnique({
      where: { id },
      select: { id: true, workspaceId: true, title: true },
    })
    if (!existing) return fail('Task not found.', 404)
    await requireWorkspaceAccess(existing.workspaceId, auth.userId)

    await db.task.update({ where: { id }, data: { deletedAt: new Date() } })
    await logActivity(
      existing.workspaceId,
      auth.userId,
      'trash',
      'task',
      id,
      `Moved task “${existing.title.slice(0, 60)}” to trash`
    )
    return ok({ id })
  })
}
