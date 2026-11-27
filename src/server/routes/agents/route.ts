import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON, rateLimit, clientKey } from '@/lib/noema/api'
import { createTask, type WorkflowId } from '@/lib/noema/agents/orchestrator'

export async function GET(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const url = new URL(req.url)
    const workspaceId = url.searchParams.get('workspaceId') ?? auth.activeWorkspaceId
    const status = url.searchParams.get('status')
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const tasks = await db.agentTask.findMany({
      where: {
        workspaceId,
        userId: auth.userId,
        ...(status ? { status } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { steps: { orderBy: { stepIndex: 'asc' } } },
    })
    return ok({
      tasks: tasks.map((t) => ({
        id: t.id,
        title: t.title,
        request: t.request,
        workflow: t.workflow,
        status: t.status,
        summary: t.summary,
        error: t.error,
        projectId: t.projectId,
        createdAt: t.createdAt,
        completedAt: t.completedAt,
        stepStates: t.steps.map((s) => ({ id: s.id, name: s.name, status: s.status })),
      })),
    })
  })
}

export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    if (!rateLimit(`agent:${auth.userId}`, 10, 60_000)) {
      return fail('Too many agent tasks started. Please wait a moment.', 429)
    }
    const body = await readJSON<{
      workspaceId?: string
      request?: string
      projectId?: string | null
      workflow?: WorkflowId
    }>(req)
    const workspaceId = body.workspaceId ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const request = (body.request ?? '').trim()
    if (!request) return fail('Describe what you want NOEMA to do.')
    if (request.length > 4000) return fail('Task description is too long.')

    const task = await createTask({
      workspaceId,
      userId: auth.userId,
      request,
      projectId: body.projectId ?? null,
      workflow: body.workflow,
    })
    return ok({ id: task.id })
  })
}
