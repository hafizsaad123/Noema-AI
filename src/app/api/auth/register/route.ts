import { db } from '@/lib/db'
import { hashPassword, createSession } from '@/lib/noema/auth'
import { encryptPassword } from '@/lib/noema/vault'
import { handle, fail, ok, readJSON, rateLimit, clientKey } from '@/lib/noema/api'

interface Body {
  name?: string
  email?: string
  password?: string
}

/**
 * Create an account and start a session immediately.
 *
 * Noema has no email verification and no password reset — by design. The
 * password is stored twice: as a login hash and as an encrypted vault copy
 * (see src/lib/noema/vault.ts) so the user can always view/download their
 * exact credentials from Settings.
 */
export async function POST(req: Request) {
  return handle(async () => {
    if (!rateLimit(clientKey(req, 'register'), 10, 60_000)) {
      return fail('Too many attempts. Please wait a minute and try again.', 429)
    }
    const body = await readJSON<Body>(req)
    const name = (body.name ?? '').trim()
    const email = (body.email ?? '').trim().toLowerCase()
    const password = body.password ?? ''

    if (!name) return fail('Enter your name.')
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail('Enter a valid email address.')
    if (password.length < 8) return fail('Password must be at least 8 characters.')

    const existing = await db.user.findUnique({ where: { email } })
    if (existing) {
      // Accounts are activated on creation, so any existing row is a real,
      // usable account — the email is taken.
      return fail('An account with this email already exists. Try signing in instead.', 409)
    }

    const user = await db.user.create({
      data: {
        email,
        name,
        passwordHash: hashPassword(password),
        passwordVault: encryptPassword(password),
        avatarColor: pickColor(email),
        emailVerifiedAt: new Date(),
      },
    })

    // Personal workspace is provisioned right away — the account is live.
    const membership = await db.workspaceMember.findFirst({ where: { userId: user.id } })
    if (!membership) {
      const firstName = (user.name ?? 'My').split(' ')[0]
      const workspace = await db.workspace.create({
        data: {
          name: `${firstName}'s Workspace`,
          type: 'personal',
          ownerId: user.id,
          members: { create: { userId: user.id, role: 'owner' } },
        },
      })
      await db.userPreference.create({
        data: { userId: user.id, activeWorkspaceId: workspace.id },
      })
    }

    const token = await createSession(user.id)
    // Token in the response for cross-origin frontends (Bearer auth).
    return ok({ ok: true, onboarded: user.onboarded, email, token })
  })
}

function pickColor(seed: string): string {
  const colors = ['#B8860B', '#26262B', '#C2410C', '#0E9F6E', '#D97706', '#DC2626', '#DFA800']
  let h = 0
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) % 997
  return colors[h % colors.length]
}
