import { requireAuth } from '@/lib/noema/auth'
import { handle, fail, ok } from '@/lib/noema/api'
import { cancelTask } from '@/lib/noema/agents/orchestrator'

interface Params { params: Promise<{ id: string }> }

export async function POST(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    await cancelTask(id, auth.userId)
    return ok({ ok: true })
  })
}
