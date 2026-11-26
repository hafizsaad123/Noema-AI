import { db } from '@/lib/db'
import { requireAuth } from '@/lib/noema/auth'
import { handle, fail, ok } from '@/lib/noema/api'
import { logActivity } from '@/lib/noema/ingest'

/** Leave a team workspace you belong to (owners cannot leave; transfer first). */
export async function POST() {
  return handle(async () => {
    const auth = await requireAuth()
    const workspaceId = auth.activeWorkspaceId
    const workspace = await db.workspace.findUnique({ where: { id: workspaceId } })
    if (!workspace) return fail('Workspace not found.', 404)
    if (workspace.ownerId === auth.userId) {
      return fail(
        'You are the owner of this workspace. Transfer ownership or delete the workspace before leaving.',
        400
      )
    }
    await db.workspaceMember.deleteMany({ where: { workspaceId, userId: auth.userId } })
    await logActivity(workspaceId, auth.userId, 'team', 'member', auth.userId, 'A member left the workspace')
    // Switch back to the personal workspace.
    const personal = await db.workspaceMember.findFirst({
      where: { userId: auth.userId, workspace: { type: 'personal' } },
    })
    if (personal) {
      await db.userPreference.upsert({
        where: { userId: auth.userId },
        create: { userId: auth.userId, activeWorkspaceId: personal.workspaceId },
        update: { activeWorkspaceId: personal.workspaceId },
      })
    }
    return ok({ ok: true })
  })
}
