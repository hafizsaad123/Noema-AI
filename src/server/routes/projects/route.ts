import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { logActivity } from '@/lib/noema/ingest'

export async function GET(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const url = new URL(req.url)
    const workspaceId = url.searchParams.get('workspaceId') ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const projects = await db.project.findMany({
      where: { workspaceId },
      orderBy: { updatedAt: 'desc' },
      include: {
        _count: {
          select: {
            items: { where: { deletedAt: null } },
            decisions: true,
            documents: { where: { deletedAt: null } },
            conversations: true,
          },
        },
      },
    })
    return ok({
      projects: projects.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        color: p.color,
        status: p.status,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
        counts: {
          knowledge: p._count.items,
          decisions: p._count.decisions,
          documents: p._count.documents,
          conversations: p._count.conversations,
        },
      })),
    })
  })
}

export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const body = await readJSON<{
      workspaceId?: string
      name?: string
      description?: string
      color?: string
    }>(req)
    const workspaceId = body.workspaceId ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const name = (body.name ?? '').trim()
    if (!name) return fail('Project name is required.')
    const color = /^#[0-9a-fA-F]{6}$/.test(body.color ?? '') ? body.color! : '#B8860B'

    const project = await db.project.create({
      data: {
        workspaceId,
        name,
        description: (body.description ?? '').trim() || null,
        color,
        createdById: auth.userId,
      },
    })
    await logActivity(workspaceId, auth.userId, 'capture', 'project', project.id, `Created project “${name}”`)
    return ok({ id: project.id })
  })
}
