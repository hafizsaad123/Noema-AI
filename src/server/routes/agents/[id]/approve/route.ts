import { db } from '@/lib/db'
import { requireAuth } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { approveTask } from '@/lib/noema/agents/orchestrator'

interface Params { params: Promise<{ id: string }> }

/** Approve or decline a pending consequential action. */
export async function POST(req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const { approvalId, decision } = await readJSON<{ approvalId?: string; decision?: string }>(req)
    if (!approvalId || !decision || !['approved', 'declined'].includes(decision)) {
      return fail('approvalId and decision ("approved"|"declined") are required.')
    }
    await approveTask(id, approvalId, decision as 'approved' | 'declined', auth.userId)
    return ok({ ok: true })
  })
}
