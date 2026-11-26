import { db } from '@/lib/db'
import { requireAuth } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { logActivity } from '@/lib/noema/ingest'

export async function GET() {
  return handle(async () => {
    const auth = await requireAuth()
    const memberships = await db.workspaceMember.findMany({
      where: { userId: auth.userId },
      include: { workspace: { include: { _count: { select: { members: true } } } } },
      orderBy: { createdAt: 'asc' },
    })
    return ok({
      workspaces: memberships.map((m) => ({
        id: m.workspace.id,
        name: m.workspace.name,
        type: m.workspace.type,
        role: m.role,
        memberCount: m.workspace._count.members,
      })),
      activeWorkspaceId: auth.activeWorkspaceId,
    })
  })
}

export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const { name, type } = await readJSON<{ name?: string; type?: string }>(req)
    const cleanName = (name ?? '').trim()
    if (!cleanName) return fail('Workspace name is required.')
    if (type !== 'team' && type !== 'personal') return fail('Workspace type must be "team" or "personal".')

    const workspace = await db.workspace.create({
      data: {
        name: cleanName,
        type,
        ownerId: auth.userId,
        members: { create: { userId: auth.userId, role: 'owner' } },
      },
    })
    await db.userPreference.upsert({
      where: { userId: auth.userId },
      create: { userId: auth.userId, activeWorkspaceId: workspace.id },
      update: { activeWorkspaceId: workspace.id },
    })
    await logActivity(workspace.id, auth.userId, 'team', 'workspace', workspace.id, `Created workspace “${cleanName}”`)
    return ok({ id: workspace.id })
  })
}
