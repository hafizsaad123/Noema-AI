// Dashboard analytics — the first screen of the workspace.
// Stats, 14-day activity series, the live graph snapshot, recents and queues
// in a single round trip.
import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, ok } from '@/lib/noema/api'
import { getGraphData } from '@/lib/noema/graph'

const DAYS = 14

function bucketSeries(dates: Date[], now: Date): number[] {
  const out = new Array<number>(DAYS).fill(0)
  const dayMs = 86_400_000
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  for (const d of dates) {
    const t = new Date(d).getTime()
    const idx = Math.floor((startOfToday + dayMs - t) / dayMs) - 1 // 0 = today
    if (idx >= 0 && idx < DAYS) out[DAYS - 1 - idx]++
  }
  return out
}

export async function GET(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const url = new URL(req.url)
    const workspaceId = url.searchParams.get('workspaceId') ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const now = new Date()
    const since = new Date(now.getTime() - DAYS * 86_400_000)

    const [
      itemDates, projectDates, docDates, edgeDates,
      counts, graph,
      recentKnowledge, recentProjects, activity, activeTasks, processing,
    ] = await Promise.all([
      db.knowledgeItem.findMany({
        where: { workspaceId, deletedAt: null, createdAt: { gte: since } },
        select: { createdAt: true },
      }),
      db.project.findMany({ where: { workspaceId, createdAt: { gte: since } }, select: { createdAt: true } }),
      db.document.findMany({ where: { workspaceId, deletedAt: null, createdAt: { gte: since } }, select: { createdAt: true } }),
      db.graphEdge.findMany({ where: { workspaceId, dismissedAt: null, createdAt: { gte: since } }, select: { createdAt: true } }),
      Promise.all([
        db.knowledgeItem.count({ where: { workspaceId, deletedAt: null } }),
        db.knowledgeItem.count({ where: { workspaceId, status: 'ready', deletedAt: null } }),
        db.project.count({ where: { workspaceId } }),
        db.document.count({ where: { workspaceId, deletedAt: null } }),
      ]),
      getGraphData(workspaceId),
      db.knowledgeItem.findMany({
        where: { workspaceId, deletedAt: null, archivedAt: null },
        orderBy: { createdAt: 'desc' },
        take: 6,
        include: { project: { select: { id: true, name: true, color: true } } },
      }),
      db.project.findMany({
        where: { workspaceId },
        orderBy: { updatedAt: 'desc' },
        take: 4,
        include: { _count: { select: { items: { where: { deletedAt: null } } } } },
      }),
      db.activityEvent.findMany({
        where: { workspaceId },
        orderBy: { createdAt: 'desc' },
        take: 8,
        include: { actor: { select: { name: true, avatarColor: true } } },
      }),
      db.agentTask.findMany({
        where: { workspaceId, userId: auth.userId, status: { in: ['queued', 'running', 'waiting_approval'] } },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
      db.knowledgeItem.findMany({
        where: { workspaceId, status: { in: ['pending', 'processing'] }, deletedAt: null },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
    ])

    return ok({
      stats: {
        notes: counts[0],
        ready: counts[1],
        projects: counts[2],
        documents: counts[3],
        connections: graph.stats.ai + graph.stats.user,
        aiConnections: graph.stats.ai,
        orphans: graph.stats.orphans,
      },
      series: {
        notes: bucketSeries(itemDates.map((i) => i.createdAt), now),
        projects: bucketSeries(projectDates.map((p) => p.createdAt), now),
        documents: bucketSeries(docDates.map((d) => d.createdAt), now),
        connections: bucketSeries(edgeDates.map((e) => e.createdAt), now),
      },
      graph,
      recentKnowledge: recentKnowledge.map((i) => ({
        id: i.id,
        title: i.title,
        contentType: i.contentType,
        status: i.status,
        summary: i.summary,
        sourceType: i.sourceType,
        project: i.project,
        createdAt: i.createdAt,
      })),
      recentProjects: recentProjects.map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        status: p.status,
        knowledgeCount: p._count.items,
      })),
      activity: activity.map((a) => ({
        id: a.id,
        type: a.type,
        summary: a.summary,
        actor: a.actor?.name ?? 'Noema AI',
        createdAt: a.createdAt,
      })),
      activeTasks: activeTasks.map((t) => ({
        id: t.id,
        title: t.title,
        status: t.status,
        workflow: t.workflow,
        createdAt: t.createdAt,
      })),
      processing: processing.map((i) => ({
        id: i.id,
        title: i.title,
        status: i.status,
        progress: i.progress,
      })),
    })
  })
}
