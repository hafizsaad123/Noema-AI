import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { logActivity } from '@/lib/noema/ingest'

/** Change a member's role or remove a member. Owner role is protected. */
export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const { memberId, action, role } = await readJSON<{
      memberId?: string
      action?: 'role' | 'remove'
      role?: string
    }>(req)
    if (!memberId || !action) return fail('memberId and action are required.')

    const member = await db.workspaceMember.findUnique({ where: { id: memberId } })
    if (!member) return fail('Member not found.', 404)

    const workspaceId = member.workspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId, 'admin')
    const workspace = await db.workspace.findUnique({ where: { id: workspaceId } })
    if (!workspace) return fail('Workspace not found.', 404)

    // Guard rails: a member cannot modify themselves or the owner.
    if (member.userId === workspace.ownerId) {
      return fail('The workspace owner cannot be modified.', 403)
    }
    if (member.userId === auth.userId && action === 'remove') {
      return fail('Use "leave workspace" to remove yourself.', 400)
    }

    if (action === 'role') {
      if (!['member', 'admin'].includes(role ?? '')) {
        return fail('Role must be member or admin.')
      }
      await db.workspaceMember.update({ where: { id: memberId }, data: { role: role! } })
      await logActivity(workspaceId, auth.userId, 'team', 'member', memberId, `Changed a member role to ${role}`)
      return ok({ ok: true })
    }

    await db.workspaceMember.delete({ where: { id: memberId } })
    await logActivity(workspaceId, auth.userId, 'team', 'member', memberId, 'Removed a member from the workspace')
    return ok({ ok: true })
  })
}
