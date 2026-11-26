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

export async function GET(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const url = new URL(req.url)
    const workspaceId = url.searchParams.get('workspaceId') ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const status = url.searchParams.get('status')
    const priority = url.searchParams.get('priority')
    const projectId = url.searchParams.get('projectId')
    const assignee = url.searchParams.get('assignee')
    const q = url.searchParams.get('q')?.trim()

    const where: Record<string, unknown> = { workspaceId, deletedAt: null }
    if (status && TASK_STATUSES.includes(status)) where.status = status
    if (priority && TASK_PRIORITIES.includes(priority)) where.priority = priority
    if (projectId === 'none') where.projectId = null
    else if (projectId) where.projectId = projectId
    if (assignee === 'me') where.assigneeId = auth.userId
    else if (assignee === 'unassigned') where.assigneeId = null
    else if (assignee) where.assigneeId = assignee
    if (q) where.title = { contains: q }

    const tasks = await db.task.findMany({
      where,
      orderBy: [{ order: 'asc' }, { createdAt: 'desc' }],
      select: taskSelect,
    })

    const all = await db.task.findMany({
      where: { workspaceId, deletedAt: null },
      select: { status: true, priority: true, dueDate: true, assigneeId: true },
    })
    const now = new Date()
    const counts = {
      total: all.length,
      byStatus: {
        todo: all.filter((t) => t.status === 'todo').length,
        in_progress: all.filter((t) => t.status === 'in_progress').length,
        review: all.filter((t) => t.status === 'review').length,
        done: all.filter((t) => t.status === 'done').length,
      },
      urgent: all.filter((t) => t.priority === 'urgent' && t.status !== 'done').length,
      overdue: all.filter(
        (t) => t.dueDate && t.dueDate < now && t.status !== 'done'
      ).length,
      dueSoon: all.filter((t) => {
        if (!t.dueDate || t.status === 'done') return false
        const diff = t.dueDate.getTime() - now.getTime()
        return diff > 0 && diff < 7 * 24 * 60 * 60 * 1000
      }).length,
      mine: all.filter((t) => t.assigneeId === auth.userId && t.status !== 'done').length,
    }

    return ok({ tasks, counts })
  })
}

export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const body = await readJSON<{
      workspaceId?: string
      title?: string
      description?: string
      status?: string
      priority?: string
      dueDate?: string | null
      assigneeId?: string | null
      projectId?: string | null
      source?: string
      sourceType?: string
      sourceId?: string
    }>(req)
    const workspaceId = body.workspaceId ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const title = (body.title ?? '').trim()
    if (!title) return fail('Task title is required.')
    if (title.length > 300) return fail('Task title is too long (max 300 characters).')

    const status = TASK_STATUSES.includes(body.status ?? '') ? body.status! : 'todo'
    const priority = TASK_PRIORITIES.includes(body.priority ?? '') ? body.priority! : 'normal'

    let dueDate: Date | null = null
    if (body.dueDate) {
      const parsed = new Date(body.dueDate)
      if (Number.isNaN(parsed.getTime())) return fail('Invalid due date.')
      dueDate = parsed
    }

    // Validate optional relations.
    let assigneeId: string | null = null
    if (body.assigneeId) {
      const member = await db.workspaceMember.findFirst({
        where: { workspaceId, userId: body.assigneeId },
      })
      if (!member) return fail('Assignee must be a member of this workspace.')
      assigneeId = body.assigneeId
    }
    let projectId: string | null = null
    if (body.projectId) {
      const project = await db.project.findFirst({ where: { id: body.projectId, workspaceId } })
      if (!project) return fail('Project not found in this workspace.')
      projectId = body.projectId
    }

    // New tasks go to the top of their status column.
    const minOrder = await db.task.findFirst({
      where: { workspaceId, status, deletedAt: null },
      orderBy: { order: 'asc' },
      select: { order: true },
    })

    const task = await db.task.create({
      data: {
        workspaceId,
        title,
        description: (body.description ?? '').trim() || null,
        status,
        priority,
        dueDate,
        assigneeId,
        projectId,
        source: body.source === 'ai' ? 'ai' : 'manual',
        sourceType: body.sourceType ?? null,
        sourceId: body.sourceId ?? null,
        order: (minOrder?.order ?? 0) - 1,
        completedAt: status === 'done' ? new Date() : null,
        createdById: auth.userId,
      },
      select: taskSelect,
    })

    await logActivity(
      workspaceId,
      auth.userId,
      body.source === 'ai' ? 'agent' : 'capture',
      'task',
      task.id,
      `${body.source === 'ai' ? 'Noema AI proposed' : 'Created'} task “${title.slice(0, 60)}”`
    )
    return ok({ task })
  })
}
