import { db } from '@/lib/db'
import { requireAuth } from '@/lib/noema/auth'
import { decryptPassword } from '@/lib/noema/vault'
import { handle, ok } from '@/lib/noema/api'

/**
 * The user's own sign-in credentials.
 *
 * Noema has no password reset, so users must always be able to see and
 * download their exact credentials. The password comes from the encrypted
 * vault copy; when it predates the vault (or the key changed) we say so and
 * point the user at changing their password once — which re-fills the vault.
 */
export async function GET() {
  return handle(async () => {
    const auth = await requireAuth()
    const user = await db.user.findUnique({ where: { id: auth.userId } })
    if (!user) return ok({ ok: true, email: '', name: '', password: null, vaultReady: false })

    const password = decryptPassword(user.passwordVault)
    return ok({
      ok: true,
      email: user.email,
      name: user.name ?? '',
      password,
      vaultReady: password !== null,
      // Google-linked accounts sign in with Google; until they deliberately
      // set a Noema password there is nothing to show in this section.
      google: Boolean(user.googleId),
    })
  })
}
