import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { logActivity } from '@/lib/noema/ingest'
import { safeJSON } from '@/lib/noema/retrieval'

export async function GET(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const url = new URL(req.url)
    const workspaceId = url.searchParams.get('workspaceId') ?? auth.activeWorkspaceId
    const projectId = url.searchParams.get('projectId')
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const decisions = await db.decision.findMany({
      where: { workspaceId, ...(projectId ? { projectId } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { project: { select: { id: true, name: true, color: true } } },
    })
    return ok({
      decisions: decisions.map((d) => ({
        id: d.id,
        title: d.title,
        context: d.context,
        statement: d.statement,
        alternatives: d.alternatives,
        rationale: d.rationale,
        evidence: safeJSON(d.evidence) ?? [],
        status: d.status,
        projectId: d.projectId,
        project: d.project,
        reviewDate: d.reviewDate,
        createdAt: d.createdAt,
      })),
    })
  })
}

export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const body = await readJSON<{
      workspaceId?: string
      title?: string
      context?: string
      statement?: string
      alternatives?: string
      rationale?: string
      status?: string
      projectId?: string | null
      reviewDate?: string | null
      supersedesId?: string | null
    }>(req)
    const workspaceId = body.workspaceId ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const title = (body.title ?? '').trim()
    const statement = (body.statement ?? '').trim()
    if (!title) return fail('Decision title is required.')
    if (!statement) return fail('Write the decision statement.')
    if (body.status && !['proposed', 'accepted', 'superseded', 'reversed'].includes(body.status)) {
      return fail('Invalid status.')
    }

    // Superseding: mark the old decision, never rewrite history.
    if (body.supersedesId) {
      const old = await db.decision.findFirst({
        where: { id: body.supersedesId, workspaceId },
      })
      if (!old) return fail('The decision to supersede was not found.', 404)
      await db.decision.update({ where: { id: old.id }, data: { status: 'superseded' } })
    }

    const decision = await db.decision.create({
      data: {
        workspaceId,
        title,
        context: body.context?.trim() || null,
        statement,
        alternatives: body.alternatives?.trim() || null,
        rationale: body.rationale?.trim() || null,
        status: body.status ?? 'accepted',
        ownerId: auth.userId,
        projectId: body.projectId ?? null,
        reviewDate: body.reviewDate ? new Date(body.reviewDate) : null,
        supersedesId: body.supersedesId ?? null,
      },
    })
    await logActivity(workspaceId, auth.userId, 'decision', 'decision', decision.id, `Recorded decision “${title}”`)
    return ok({ id: decision.id })
  })
}
