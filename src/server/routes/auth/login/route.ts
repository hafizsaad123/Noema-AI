import { db } from '@/lib/db'
import { createSession, verifyPassword } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON, rateLimit, clientKey } from '@/lib/noema/api'

export async function POST(req: Request) {
  return handle(async () => {
    if (!rateLimit(clientKey(req, 'login'), 15, 60_000)) {
      return fail('Too many attempts. Please wait a minute and try again.', 429)
    }
    const { email, password } = await readJSON<{ email?: string; password?: string }>(req)
    const normalized = (email ?? '').trim().toLowerCase()
    if (!normalized || !password) return fail('Email and password are required.')

    const user = await db.user.findUnique({ where: { email: normalized } })
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return fail('Incorrect email or password.', 401)
    }

    const token = await createSession(user.id)
    // The token is also returned so cross-origin frontends (pre-rendered on a
    // different host) can carry it as a Bearer header — cookies don't travel.
    return ok({ ok: true, onboarded: user.onboarded, token })
  })
}
