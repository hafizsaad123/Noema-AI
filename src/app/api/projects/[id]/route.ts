import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { logActivity } from '@/lib/noema/ingest'
import { safeJSON } from '@/lib/noema/retrieval'

interface Params { params: Promise<{ id: string }> }

export async function GET(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const project = await db.project.findUnique({ where: { id } })
    if (!project) return fail('Project not found.', 404)
    await requireWorkspaceAccess(project.workspaceId, auth.userId)

    const [items, decisions, documents, activity, conversations] = await Promise.all([
      db.knowledgeItem.findMany({
        where: { projectId: id, deletedAt: null },
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: { id: true, title: true, contentType: true, status: true, summary: true, createdAt: true, topics: true },
      }),
      db.decision.findMany({
        where: { projectId: id },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      db.document.findMany({
        where: { projectId: id, deletedAt: null },
        orderBy: { updatedAt: 'desc' },
        take: 20,
        select: { id: true, title: true, docType: true, source: true, updatedAt: true },
      }),
      db.activityEvent.findMany({
        where: {
          workspaceId: project.workspaceId,
          OR: [
            { entityType: 'project', entityId: id },
            { entityType: 'knowledge', entityId: { in: await db.knowledgeItem.findMany({ where: { projectId: id, deletedAt: null }, select: { id: true } }).then((rows) => rows.map((r) => r.id)) } },
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 15,
        include: { actor: { select: { name: true } } },
      }),
      db.conversation.findMany({
        where: { projectId: id, userId: auth.userId },
        orderBy: { updatedAt: 'desc' },
        take: 10,
      }),
    ])

    return ok({
      project: {
        id: project.id,
        name: project.name,
        description: project.description,
        color: project.color,
        status: project.status,
        createdAt: project.createdAt,
      },
      knowledge: items.map((i) => ({ ...i, topics: safeJSON<string[]>(i.topics) ?? [] })),
      decisions: decisions.map((d) => ({ ...d, evidence: safeJSON(d.evidence) ?? [] })),
      documents,
      activity: activity.map((a) => ({
        id: a.id,
        type: a.type,
        summary: a.summary,
        actor: a.actor?.name ?? 'Someone',
        createdAt: a.createdAt,
      })),
      conversations: conversations.map((c) => ({ id: c.id, title: c.title, updatedAt: c.updatedAt })),
    })
  })
}

export async function PATCH(req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const project = await db.project.findUnique({ where: { id } })
    if (!project) return fail('Project not found.', 404)
    await requireWorkspaceAccess(project.workspaceId, auth.userId)

    const body = await readJSON<{ name?: string; description?: string; color?: string; status?: string }>(req)
    const data: Record<string, unknown> = {}
    if (body.name?.trim()) data.name = body.name.trim()
    if (body.description !== undefined) data.description = body.description.trim() || null
    if (body.color && /^#[0-9a-fA-F]{6}$/.test(body.color)) data.color = body.color
    if (body.status && ['active', 'paused', 'completed'].includes(body.status)) data.status = body.status

    await db.project.update({ where: { id }, data })
    return ok({ ok: true })
  })
}

export async function DELETE(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const project = await db.project.findUnique({ where: { id } })
    if (!project) return fail('Project not found.', 404)
    await requireWorkspaceAccess(project.workspaceId, auth.userId)

    // Detach knowledge items and decisions, then remove the project.
    await db.$transaction([
      db.knowledgeItem.updateMany({ where: { projectId: id }, data: { projectId: null } }),
      db.decision.updateMany({ where: { projectId: id }, data: { projectId: null } }),
      db.conversation.updateMany({ where: { projectId: id }, data: { projectId: null } }),
      db.document.updateMany({ where: { projectId: id }, data: { projectId: null } }),
      db.project.delete({ where: { id } }),
    ])
    await logActivity(project.workspaceId, auth.userId, 'trash', 'project', id, `Deleted project “${project.name}”`)
    return ok({ ok: true })
  })
}
