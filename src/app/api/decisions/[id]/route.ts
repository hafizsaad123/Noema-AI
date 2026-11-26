import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'

interface Params { params: Promise<{ id: string }> }

export async function PATCH(req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const decision = await db.decision.findUnique({ where: { id } })
    if (!decision) return fail('Decision not found.', 404)
    await requireWorkspaceAccess(decision.workspaceId, auth.userId)

    const body = await readJSON<{
      title?: string
      context?: string
      statement?: string
      alternatives?: string
      rationale?: string
      status?: string
      reviewDate?: string | null
    }>(req)
    const data: Record<string, unknown> = {}
    if (body.title?.trim()) data.title = body.title.trim()
    if (body.context !== undefined) data.context = body.context.trim() || null
    if (body.statement?.trim()) data.statement = body.statement.trim()
    if (body.alternatives !== undefined) data.alternatives = body.alternatives.trim() || null
    if (body.rationale !== undefined) data.rationale = body.rationale.trim() || null
    if (body.status && ['proposed', 'accepted', 'superseded', 'reversed'].includes(body.status)) data.status = body.status
    if (body.reviewDate !== undefined) data.reviewDate = body.reviewDate ? new Date(body.reviewDate) : null

    await db.decision.update({ where: { id }, data })
    return ok({ ok: true })
  })
}

export async function DELETE(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const decision = await db.decision.findUnique({ where: { id } })
    if (!decision) return fail('Decision not found.', 404)
    await requireWorkspaceAccess(decision.workspaceId, auth.userId)
    await db.decision.delete({ where: { id } })
    return ok({ ok: true })
  })
}
