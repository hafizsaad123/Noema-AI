import { db } from '@/lib/db'
import { generateToken } from '@/lib/noema/auth'
import { sendResetEmail, isEmailConfigured, baseUrlFrom } from '@/lib/noema/mailer'
import { handle, fail, ok, readJSON, rateLimit, clientKey } from '@/lib/noema/api'

/** Reset links are single-use and live for one hour. */
const RESET_MINUTES = 60

/**
 * Start a password reset: email a single-use reset link.
 *
 * Always answers ok for a well-formed address — never reveals whether an
 * account exists. When the account exists, any earlier pending link is
 * invalidated and a fresh token is issued.
 */
export async function POST(req: Request) {
  return handle(async () => {
    if (!rateLimit(clientKey(req, 'forgot-password'), 5, 10 * 60_000)) {
      return fail('Too many attempts. Please wait a few minutes and try again.', 429)
    }
    if (!isEmailConfigured()) {
      return fail('Email delivery is not configured on this server. Please contact support.', 503)
    }

    const { email } = await readJSON<{ email?: string }>(req)
    const normalized = (email ?? '').trim().toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalized)) return fail('Enter a valid email address.')

    const user = await db.user.findUnique({ where: { email: normalized } })
    if (user) {
      // One live link per account: retire any earlier pending tokens first.
      await db.passwordResetToken.deleteMany({ where: { userId: user.id, usedAt: null } })
      const token = generateToken()
      await db.passwordResetToken.create({
        data: {
          token,
          userId: user.id,
          expiresAt: new Date(Date.now() + RESET_MINUTES * 60_000),
        },
      })
      const resetUrl = `${baseUrlFrom(req)}/#/reset-password?token=${token}`
      try {
        await sendResetEmail({
          name: user.name,
          email: user.email,
          resetUrl,
          expiresInMinutes: RESET_MINUTES,
        })
      } catch (err) {
        // Never leak account existence through delivery failures — log it and
        // still answer ok; the address owner can simply try again.
        console.error('[noema-auth] reset email failed:', err)
      }
    }

    return ok({ ok: true })
  })
}
