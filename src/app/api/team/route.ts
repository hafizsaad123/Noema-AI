import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON, rateLimit, clientKey } from '@/lib/noema/api'
import { logActivity } from '@/lib/noema/ingest'
import { sendInviteEmail, isEmailConfigured, baseUrlFrom, InviteEmailOptions } from '@/lib/noema/mailer'

/** Send an invitation email with one automatic retry — Gmail SMTP
 *  occasionally drops the first connection; a single quick retry fixes the
 *  vast majority of transient failures without making the request slow. */
async function sendInviteWithRetry(opts: InviteEmailOptions): Promise<void> {
  let lastErr: unknown
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await sendInviteEmail(opts)
      return
    } catch (err) {
      lastErr = err
      console.error(`[team-invite] send attempt ${attempt} failed for ${opts.to}:`, err)
      if (attempt < 2) await new Promise((r) => setTimeout(r, 750))
    }
  }
  throw lastErr
}

export async function GET() {
  return handle(async () => {
    const auth = await requireAuth()
    const { workspaceId } = await readQuery(auth.activeWorkspaceId)
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const [members, invitations] = await Promise.all([
      db.workspaceMember.findMany({
        where: { workspaceId },
        include: { user: true },
        orderBy: { createdAt: 'asc' },
      }),
      db.invitation.findMany({
        where: { workspaceId, status: 'pending', expiresAt: { gt: new Date() } },
        orderBy: { createdAt: 'desc' },
      }),
    ])

    return ok({
      members: members.map((m) => ({
        id: m.id,
        userId: m.user.id,
        name: m.user.name,
        email: m.user.email,
        role: m.role,
        avatarColor: m.user.avatarColor,
        isYou: m.user.id === auth.userId,
        joinedAt: m.createdAt,
      })),
      invitations: invitations.map((i) => ({
        id: i.id,
        email: i.email,
        role: i.role,
        token: i.token,
        expiresAt: i.expiresAt,
      })),
    })
  })
}

function readQuery(fallback: string) {
  return Promise.resolve({ workspaceId: fallback })
}

export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const { email, role, workspaceId } = await readJSON<{
      email?: string
      role?: string
      workspaceId?: string
    }>(req)
    const wsId = workspaceId ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(wsId, auth.userId, 'admin')

    const normalized = (email ?? '').trim().toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalized)) return fail('Enter a valid email address.')
    if (!['member', 'admin'].includes(role ?? '')) return fail('Role must be member or admin.')

    const workspace = await db.workspace.findUnique({ where: { id: wsId } })
    if (!workspace || workspace.type !== 'team') {
      return fail('Invitations can only be sent for team workspaces.')
    }

    const existingUser = await db.user.findUnique({ where: { email: normalized } })
    if (existingUser) {
      const alreadyMember = await db.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId: wsId, userId: existingUser.id } },
      })
      if (alreadyMember) return fail('This person is already a member of the workspace.', 409)
    }

    const pending = await db.invitation.findFirst({
      where: { workspaceId: wsId, email: normalized, status: 'pending', expiresAt: { gt: new Date() } },
    })
    if (pending) return fail('An invitation for this email is already pending.', 409)

    const token = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '')
    const invitation = await db.invitation.create({
      data: {
        workspaceId: wsId,
        email: normalized,
        role: role!,
        token,
        invitedById: auth.userId,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    })
    await logActivity(wsId, auth.userId, 'team', 'invitation', invitation.id, `Invited ${normalized} as ${role}`)

    // Email the invitation when delivery is configured. The invite link is
    // always included in the response as a manual-sharing fallback.
    const inviteUrl = `${baseUrlFrom(req)}/#/invite/${token}`
    let emailSent = false
    if (isEmailConfigured()) {
      try {
        await sendInviteWithRetry({
          to: normalized,
          inviterName: auth.name,
          workspaceName: workspace.name,
          role: role!,
          inviteUrl,
          expiresInDays: 7,
        })
        emailSent = true
      } catch (err) {
        console.error('[team-invite] all send attempts failed:', err)
      }
    }

    return ok({
      id: invitation.id,
      emailConfigured: isEmailConfigured(),
      emailSent,
      // Always surface the link — it works even if the email bounces.
      invitePath: `#/invite/${token}`,
      inviteUrl,
    })
  })
}

// Re-send the email for an existing pending invitation. Lets an admin
// recover from a transient delivery failure without generating a new link.
export async function PUT(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const { invitationId, workspaceId } = await readJSON<{
      invitationId?: string
      workspaceId?: string
    }>(req)
    const wsId = workspaceId ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(wsId, auth.userId, 'admin')

    if (!invitationId) return fail('Missing invitation id.')
    if (!rateLimit(clientKey(req, 'team-resend'), 10, 60_000)) {
      return fail('Too many resend attempts. Please wait a moment and try again.', 429)
    }

    const invitation = await db.invitation.findUnique({ where: { id: invitationId } })
    if (!invitation || invitation.workspaceId !== wsId) {
      return fail('Invitation not found in this workspace.', 404)
    }
    if (invitation.status !== 'pending' || invitation.expiresAt <= new Date()) {
      return fail('This invitation is no longer pending — generate a new one.', 409)
    }

    const workspace = await db.workspace.findUnique({ where: { id: wsId } })
    if (!workspace) return fail('Workspace not found.', 404)

    const inviteUrl = `${baseUrlFrom(req)}/#/invite/${invitation.token}`
    let emailSent = false
    if (isEmailConfigured()) {
      try {
        await sendInviteWithRetry({
          to: invitation.email,
          inviterName: auth.name,
          workspaceName: workspace.name,
          role: invitation.role,
          inviteUrl,
          expiresInDays: 7,
        })
        emailSent = true
      } catch (err) {
        console.error('[team-invite] resend failed:', err)
      }
    }

    return ok({ emailSent, emailConfigured: isEmailConfigured() })
  })
}
