import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { randomBytes } from 'crypto'
import { db } from '@/lib/db'
import { createSession, hashPassword } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON, rateLimit, clientKey } from '@/lib/noema/api'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY

/**
 * "Continue with Google" — the bridge between Supabase Auth and the Noema
 * session.
 *
 * The browser runs the Google OAuth flow through Supabase
 * (supabase.auth.signInWithOAuth) and lands back on the SPA with a Supabase
 * session. It posts that session's access token here; the token is verified
 * against the Supabase Auth server, and the matching Noema user gets a normal
 * Noema session (httpOnly cookie + Bearer token — same as /api/auth/login).
 *
 * First-time Google users get a Noema account provisioned automatically:
 * personal workspace, unusable random password (they sign in with Google),
 * and their email marked verified (Google already proved it).
 */
export async function POST(req: Request) {
  return handle(async () => {
    if (!rateLimit(clientKey(req, 'google-auth'), 15, 60_000)) {
      return fail('Too many attempts. Please wait a minute and try again.', 429)
    }
    const { accessToken } = await readJSON<{ accessToken?: string }>(req)
    if (!accessToken) return fail('Missing Supabase access token.')

    // Verify the token against the Supabase Auth server. This call fails with
    // 401 for invalid/expired tokens, so client-supplied values never reach
    // the database unvetted.
    const supabase = createSupabaseClient(SUPABASE_URL!, SUPABASE_KEY!, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data, error } = await supabase.auth.getUser(accessToken)
    if (error || !data.user?.email) {
      return fail('Google sign-in could not be verified. Please try again.', 401)
    }

    const email = data.user.email.trim().toLowerCase()
    const googleId = data.user.app_metadata?.provider_id ?? data.user.user_metadata?.provider_id ?? null
    const meta = (data.user.user_metadata ?? {}) as Record<string, unknown>
    const name =
      (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
      (typeof meta.name === 'string' && meta.name.trim()) ||
      null

    let user = await db.user.findUnique({ where: { email } })

    if (!user) {
      // A brand-new account via Google. The password hash is a random,
      // unguessable value — password sign-in stays impossible until the user
      // deliberately sets a password from Settings → Profile.
      user = await db.user.create({
        data: {
          email,
          name: name ?? email.split('@')[0],
          passwordHash: hashPassword(randomBytes(48).toString('hex')),
          avatarColor: pickColor(email),
          emailVerifiedAt: new Date(),
          googleId: googleId ?? undefined,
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
      return ok({ ok: true, onboarded: user.onboarded, email, token, created: true })
    }

    // Existing account: link Google to it (once) and keep the profile fresh —
    // backfill a missing name and treat the email as verified now that Google
    // has proven its ownership.
    const patch: { googleId?: string; name?: string; emailVerifiedAt?: Date } = {}
    if (googleId && !user.googleId) patch.googleId = googleId
    if (!user.name && name) patch.name = name
    if (!user.emailVerifiedAt) patch.emailVerifiedAt = new Date()
    if (Object.keys(patch).length) {
      user = await db.user.update({ where: { id: user.id }, data: patch })
    }

    const token = await createSession(user.id)
    return ok({ ok: true, onboarded: user.onboarded, token })
  })
}

function pickColor(seed: string): string {
  const colors = ['#B8860B', '#26262B', '#C2410C', '#0E9F6E', '#D97706', '#DC2626', '#DFA800']
  let h = 0
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) % 997
  return colors[h % colors.length]
}
