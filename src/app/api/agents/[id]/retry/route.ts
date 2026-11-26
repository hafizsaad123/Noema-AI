import { db } from '@/lib/db'
import { requireAuth } from '@/lib/noema/auth'
import { handle, fail, ok } from '@/lib/noema/api'
import { createTask } from '@/lib/noema/agents/orchestrator'

interface Params { params: Promise<{ id: string }> }

/** Retry a failed task as a fresh task with the same request. */
export async function POST(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const task = await db.agentTask.findUnique({ where: { id } })
    if (!task) return fail('Task not found.', 404)
    if (task.userId !== auth.userId) return fail('Access denied.', 403)
    if (task.status !== 'failed') return fail('Only failed tasks can be retried.', 400)

    const newTask = await createTask({
      workspaceId: task.workspaceId,
      userId: task.userId,
      request: task.request,
      projectId: task.projectId,
      workflow: task.workflow as never,
    })
    await db.agentTask.update({
      where: { id: task.id },
      data: { retries: { increment: 1 } },
    })
    return ok({ id: newTask.id })
  })
}
