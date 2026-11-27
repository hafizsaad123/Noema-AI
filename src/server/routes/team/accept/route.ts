import { db } from '@/lib/db'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'

/** Accept a workspace invitation via token (from invite link). */
export async function POST(req: Request) {
  return handle(async () => {
    const { token } = await readJSON<{ token?: string }>(req)
    if (!token) return fail('Invitation token is missing.')

    const invitation = await db.invitation.findUnique({
      where: { token },
      include: { workspace: true },
    })
    if (!invitation || invitation.status !== 'pending' || invitation.expiresAt < new Date()) {
      return fail('This invitation is invalid or has expired.', 400)
    }

    // Session may or may not exist; the client ensures the user is signed in
    // with the invited email before calling this endpoint.
    const { getAuth } = await import('@/lib/noema/auth')
    const auth = await getAuth()
    if (!auth) return fail('Sign in to accept this invitation.', 401)

    if (auth.email.toLowerCase() !== invitation.email.toLowerCase()) {
      return fail(
        `This invitation was sent to ${invitation.email}. Sign in with that email to accept it.`,
        403
      )
    }

    const existing = await db.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: invitation.workspaceId, userId: auth.userId } },
    })

    await db.$transaction(async (tx) => {
      if (!existing) {
        await tx.workspaceMember.create({
          data: { workspaceId: invitation.workspaceId, userId: auth.userId, role: invitation.role },
        })
      }
      await tx.invitation.update({
        where: { id: invitation.id },
        data: { status: 'accepted', acceptedAt: new Date(), acceptedById: auth.userId },
      })
    })

    return ok({ ok: true, workspaceId: invitation.workspaceId, workspaceName: invitation.workspace.name })
  })
}

export async function GET(req: Request) {
  return handle(async () => {
    const url = new URL(req.url)
    const token = url.searchParams.get('token')
    if (!token) return fail('Invitation token is missing.')
    const invitation = await db.invitation.findUnique({
      where: { token },
      include: { workspace: true, invitedBy: true },
    })
    if (!invitation || invitation.status !== 'pending' || invitation.expiresAt < new Date()) {
      return fail('This invitation is invalid or has expired.', 400)
    }
    return ok({
      workspaceName: invitation.workspace.name,
      workspaceType: invitation.workspace.type,
      role: invitation.role,
      invitedByName: invitation.invitedBy.name,
      email: invitation.email,
      expiresAt: invitation.expiresAt,
    })
  })
}
