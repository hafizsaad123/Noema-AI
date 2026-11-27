import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, ok } from '@/lib/noema/api'

/** Workspace home overview: recents, tasks, processing queue, stats. */
export async function GET(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const url = new URL(req.url)
    const workspaceId = url.searchParams.get('workspaceId') ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const [recentKnowledge, recentProjects, activeTasks, processing, activity, stats] = await Promise.all([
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
      db.activityEvent.findMany({
        where: { workspaceId },
        orderBy: { createdAt: 'desc' },
        take: 8,
        include: { actor: { select: { name: true, avatarColor: true } } },
      }),
      Promise.all([
        db.knowledgeItem.count({ where: { workspaceId, deletedAt: null } }),
        db.knowledgeItem.count({ where: { workspaceId, status: 'ready', deletedAt: null } }),
        db.project.count({ where: { workspaceId } }),
        db.agentTask.count({ where: { workspaceId, userId: auth.userId } }),
        db.document.count({ where: { workspaceId, deletedAt: null } }),
        db.decision.count({ where: { workspaceId } }),
      ]),
    ])

    return ok({
      recentKnowledge: recentKnowledge.map((i) => ({
        id: i.id,
        title: i.title,
        contentType: i.contentType,
        status: i.status,
        summary: i.summary,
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
      activity: activity.map((a) => ({
        id: a.id,
        type: a.type,
        summary: a.summary,
        actor: a.actor?.name ?? 'System',
        createdAt: a.createdAt,
      })),
      stats: {
        knowledge: stats[0],
        ready: stats[1],
        projects: stats[2],
        agentTasks: stats[3],
        documents: stats[4],
        decisions: stats[5],
      },
    })
  })
}
