import { db } from '@/lib/db'
import { requireAuth, getMembership } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'

export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const { workspaceId } = await readJSON<{ workspaceId?: string }>(req)
    if (!workspaceId) return fail('workspaceId is required.')

    const membership = await getMembership(workspaceId, auth.userId)
    if (!membership) return fail('You do not have access to this workspace.', 403)

    await db.userPreference.upsert({
      where: { userId: auth.userId },
      create: { userId: auth.userId, activeWorkspaceId: workspaceId },
      update: { activeWorkspaceId: workspaceId },
    })
    await db.workspaceMember.update({
      where: { id: membership.id },
      data: { updatedAt: new Date() },
    })
    return ok({ ok: true })
  })
}
