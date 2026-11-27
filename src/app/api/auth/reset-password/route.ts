import { db } from '@/lib/db'
import { createSession, hashPassword } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON, rateLimit, clientKey } from '@/lib/noema/api'

/**
 * Finish a password reset: consume the single-use token from the email link,
 * rotate the password, sign out every other session and issue a fresh one —
 * the caller lands in the workspace exactly like a normal sign-in.
 */
export async function POST(req: Request) {
  return handle(async () => {
    if (!rateLimit(clientKey(req, 'reset-password'), 10, 10 * 60_000)) {
      return fail('Too many attempts. Please wait a few minutes and try again.', 429)
    }
    const { token, password } = await readJSON<{ token?: string; password?: string }>(req)
    if (!token) return fail('This reset link is missing its token. Request a new one.')
    if (!password || password.length < 8) return fail('Password must be at least 8 characters.')

    const row = await db.passwordResetToken.findUnique({
      where: { token },
      include: { user: true },
    })
    if (!row || row.usedAt || row.expiresAt < new Date()) {
      return fail('This reset link is invalid or has expired. Request a new one.')
    }

    const now = new Date()
    // Consume the token, rotate the password and sign out all other sessions
    // in one step (the reset email states this behaviour).
    await db.$transaction([
      db.passwordResetToken.update({ where: { id: row.id }, data: { usedAt: now } }),
      db.passwordResetToken.deleteMany({ where: { userId: row.userId, usedAt: null } }),
      db.user.update({
        where: { id: row.userId },
        data: { passwordHash: hashPassword(password) },
      }),
      db.session.deleteMany({ where: { userId: row.userId } }),
    ])

    const fresh = await createSession(row.userId)
    // Token in the response for cross-origin frontends (Bearer auth).
    return ok({ ok: true, onboarded: row.user.onboarded, email: row.user.email, token: fresh })
  })
}
