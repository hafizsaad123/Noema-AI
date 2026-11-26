import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'

export async function GET(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const url = new URL(req.url)
    const workspaceId = url.searchParams.get('workspaceId') ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const conversations = await db.conversation.findMany({
      where: { workspaceId, userId: auth.userId, archivedAt: null },
      orderBy: { updatedAt: 'desc' },
      take: 50,
      include: { project: { select: { id: true, name: true, color: true } } },
    })
    return ok({
      conversations: conversations.map((c) => ({
        id: c.id,
        title: c.title,
        projectId: c.projectId,
        project: c.project,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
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
      projectId?: string | null
    }>(req)
    const workspaceId = body.workspaceId ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)
    const conversation = await db.conversation.create({
      data: {
        workspaceId,
        userId: auth.userId,
        title: (body.title ?? 'New conversation').slice(0, 120),
        projectId: body.projectId ?? null,
      },
    })
    return ok({ id: conversation.id })
  })
}
