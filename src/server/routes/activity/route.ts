import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, ok } from '@/lib/noema/api'

export async function GET(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const url = new URL(req.url)
    const workspaceId = url.searchParams.get('workspaceId') ?? auth.activeWorkspaceId
    const filter = url.searchParams.get('filter') ?? 'all'
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const where: Record<string, unknown> = { workspaceId }
    if (filter === 'captures') where.type = 'capture'
    if (filter === 'processing') where.type = 'processing'
    if (filter === 'agents') where.type = 'agent'
    if (filter === 'documents') where.type = 'document'
    if (filter === 'team') where.type = 'team'
    if (filter === 'decisions') where.type = 'decision'

    const events = await db.activityEvent.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 80,
      include: { actor: { select: { name: true, avatarColor: true } } },
    })
    return ok({
      events: events.map((e) => ({
        id: e.id,
        type: e.type,
        summary: e.summary,
        actor: e.actor?.name ?? 'System',
        actorColor: e.actor?.avatarColor ?? '#26262B',
        entityType: e.entityType,
        entityId: e.entityId,
        createdAt: e.createdAt,
      })),
    })
  })
}
