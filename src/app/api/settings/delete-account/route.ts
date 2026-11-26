import { db } from '@/lib/db'
import { requireAuth, verifyPassword, destroySession } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { logActivity } from '@/lib/noema/ingest'

/** Permanently delete the account and all owned workspaces (irreversible). */
export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const { password } = await readJSON<{ password?: string }>(req)
    if (!password) return fail('Enter your password to confirm deletion.')

    const user = await db.user.findUnique({ where: { id: auth.userId } })
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return fail('Password is incorrect.', 403)
    }

    // Personal workspaces owned by the user are removed entirely.
    // For team workspaces the user owns, ownership transfer is required first.
    const ownedTeam = await db.workspace.findFirst({
      where: { ownerId: auth.userId, type: 'team' },
    })
    if (ownedTeam) {
      return fail(
        `You still own the team workspace “${ownedTeam.name}”. Transfer ownership or delete it in Team settings before deleting your account.`,
        400
      )
    }

    const personalWorkspaces = await db.workspace.findMany({
      where: { ownerId: auth.userId, type: 'personal' },
      select: { id: true },
    })
    for (const ws of personalWorkspaces) {
      await logActivity(ws.id, auth.userId, 'system', 'account', auth.userId, 'Workspace deleted with account deletion')
      await db.workspace.delete({ where: { id: ws.id } })
    }
    await destroySession()
    await db.user.delete({ where: { id: auth.userId } })
    return ok({ ok: true })
  })
}
