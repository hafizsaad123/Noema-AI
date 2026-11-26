import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok } from '@/lib/noema/api'
import { safeJSON } from '@/lib/noema/retrieval'

interface Params { params: Promise<{ id: string }> }

export async function GET(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const task = await db.agentTask.findUnique({
      where: { id },
      include: {
        steps: { orderBy: { stepIndex: 'asc' } },
        approvals: { orderBy: { createdAt: 'desc' } },
      },
    })
    if (!task) return fail('Task not found.', 404)
    if (task.userId !== auth.userId) return fail('You do not have access to this task.', 403)
    await requireWorkspaceAccess(task.workspaceId, auth.userId)

    return ok({
      task: {
        id: task.id,
        title: task.title,
        request: task.request,
        workflow: task.workflow,
        status: task.status,
        summary: task.summary,
        error: task.error,
        projectId: task.projectId,
        retries: task.retries,
        createdAt: task.createdAt,
        startedAt: task.startedAt,
        completedAt: task.completedAt,
        result: safeJSON(task.result),
      },
      steps: task.steps.map((s) => ({
        id: s.id,
        stepIndex: s.stepIndex,
        name: s.name,
        description: s.description,
        status: s.status,
        toolName: s.toolName,
        inputSummary: safeJSON(s.inputSummary),
        output: safeJSON(s.output),
        startedAt: s.startedAt,
        completedAt: s.completedAt,
      })),
      approvals: task.approvals.map((a) => ({
        id: a.id,
        action: a.action,
        details: safeJSON(a.details),
        status: a.status,
        createdAt: a.createdAt,
        decidedAt: a.decidedAt,
      })),
    })
  })
}
