// NOEMA authentication — real credential auth with DB-backed sessions,
// scrypt password hashing, and httpOnly cookies. Server-side only.
//
// Sessions resolve from TWO sources: the httpOnly cookie (same-origin
// deploys, local dev) and an `Authorization: Bearer <token>` header (the
// pre-rendered frontend hosted on a different origin than the API — cookies
// don't travel cross-origin, but the SPA keeps the token in localStorage).
//
// The request (its headers, and the response's queued Set-Cookie values)
// flows through the AsyncLocalStorage request context (request-context.ts),
// set by src/server/router.ts on every dispatched request — both in the
// Netlify Function (production) and in local dev. No next/headers dependency:
// the API no longer runs inside a Next server.
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'crypto'
import { db } from '@/lib/db'
import { queueSetCookie, requestContext } from '@/server/request-context'

export const SESSION_COOKIE = 'noema_session'

// Noema sessions never expire on their own — a signed-in user stays signed in
// (across browser restarts, server restarts and redeploys) until they press
// "Sign out". Ten years is effectively "forever" for a browser cookie, and
// the row is topped up below so even the DB side never lapses.
const SESSION_DAYS = 3650
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000

// Sliding renewal: when a session row has less than ~11 months left, silently
// extend it back to the full horizon. This also migrates rows created under
// the old 30-day policy the first time their owner shows up again.
const RENEW_BELOW_MS = 335 * 24 * 60 * 60 * 1000

// ---------------------------------------------------------------------------
// Password hashing (scrypt — no external deps)
// ---------------------------------------------------------------------------

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, 64).toString('hex')
  return `${salt}:${hash}`
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':')
  if (!salt || !hash) return false
  const candidate = scryptSync(password, salt, 64)
  const expected = Buffer.from(hash, 'hex')
  return candidate.length === expected.length && timingSafeEqual(candidate, expected)
}

export function hashContent(content: string): string {
  return createHash('sha256').update(content).digest('hex')
}

export function generateToken(): string {
  return randomBytes(32).toString('hex')
}

// ---------------------------------------------------------------------------
// Cookie serialization (web-standard Set-Cookie queue — no next/headers)
// ---------------------------------------------------------------------------

function serializeSessionCookie(token: string, expiresAt: Date): string {
  const secure = process.env.NODE_ENV === 'production'
  return [
    `${SESSION_COOKIE}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    secure ? 'Secure' : null,
    `Expires=${expiresAt.toUTCString()}`,
  ]
    .filter(Boolean)
    .join('; ')
}

function sessionCookieExpiry(): string {
  return new Date(0).toUTCString()
}

function readCookie(name: string): string | null {
  const header = requestContext()?.request.headers.get('cookie')
  if (!header) return null
  const match = header.match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`))
  return match ? decodeURIComponent(match[1]) : null
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

export async function createSession(userId: string): Promise<string> {
  const token = generateToken()
  const expiresAt = new Date(Date.now() + SESSION_MS)
  await db.session.create({ data: { token, userId, expiresAt } })
  // Queued on the request context; the router merges it into the response as
  // a Set-Cookie header (same-origin deployments and local dev). Cross-origin
  // frontends use the returned Bearer token instead — cookies don't travel.
  queueSetCookie(serializeSessionCookie(token, expiresAt))
  return token
}

/**
 * Re-issue the session cookie with a fresh "never expires" horizon.
 *
 * Called from /api/auth/me on every app load, so cookies issued under the old
 * 30-day policy are transparently upgraded to the 10-year one. No-op when the
 * request carries no cookie (cross-origin Bearer clients).
 */
export async function refreshSessionCookie(): Promise<void> {
  const token = readCookie(SESSION_COOKIE)
  if (!token) return
  queueSetCookie(serializeSessionCookie(token, new Date(Date.now() + SESSION_MS)))
}

/** Session token from the Authorization: Bearer header, if present. */
export function bearerToken(): string | null {
  const authz = requestContext()?.request.headers.get('authorization')
  if (!authz?.toLowerCase().startsWith('bearer ')) return null
  const token = authz.slice(7).trim()
  return token || null
}

export async function destroySession(): Promise<void> {
  const cookieToken = readCookie(SESSION_COOKIE)
  const bearer = bearerToken()
  // Sign-out must kill the session regardless of which transport carried it.
  for (const t of new Set([cookieToken, bearer].filter((x): x is string => Boolean(x)))) {
    await db.session.deleteMany({ where: { token: t } })
  }
  if (cookieToken) queueSetCookie(sessionCookieExpiry())
}

export interface AuthContext {
  userId: string
  email: string
  name: string | null
  onboarded: boolean
  activeWorkspaceId: string
}

/** Resolve the current authenticated user + active workspace, or null. */
export async function getAuth(): Promise<AuthContext | null> {
  const token = readCookie(SESSION_COOKIE) ?? bearerToken()
  if (!token) return null

  const session = await db.session.findUnique({
    where: { token },
    include: {
      user: {
        include: {
          memberships: true,
          preferences: true,
        },
      },
    },
  })
  if (!session || session.expiresAt < new Date()) return null

  // Sliding renewal — top the row back up when it approaches the horizon.
  // Old 30-day rows are upgraded to 10 years the first time they're seen.
  if (session.expiresAt.getTime() - Date.now() < RENEW_BELOW_MS) {
    try {
      await db.session.update({
        where: { token },
        data: { expiresAt: new Date(Date.now() + SESSION_MS) },
      })
    } catch {
      // Non-fatal — the session stays valid under its current expiry.
    }
  }

  const user = session.user
  const memberships = await db.workspaceMember.findMany({
    where: { userId: user.id },
    include: { workspace: true },
    orderBy: { updatedAt: 'desc' },
  })
  if (!memberships.length) return null

  // Active workspace: persisted preference if still valid, else first membership.
  const preferred = user.preferences?.activeWorkspaceId
  const active =
    memberships.find((m) => m.workspaceId === preferred) ?? memberships[0]

  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    onboarded: user.onboarded,
    activeWorkspaceId: active.workspaceId,
  }
}

/** API guard — returns auth context or throws a 401 response. */
export async function requireAuth(): Promise<AuthContext> {
  const auth = await getAuth()
  if (!auth) {
    throw new AuthError('Authentication required')
  }
  return auth
}

export class AuthError extends Error {
  status: number
  constructor(message: string, status = 401) {
    super(message)
    this.status = status
  }
}

// ---------------------------------------------------------------------------
// Workspace authorization
// ---------------------------------------------------------------------------

export type Role = 'owner' | 'admin' | 'member'

const ROLE_RANK: Record<Role, number> = { member: 1, admin: 2, owner: 3 }

export async function getMembership(workspaceId: string, userId: string) {
  return db.workspaceMember.findUnique({
    where: { workspaceId_userId: { workspaceId, userId } },
  })
}

export async function requireWorkspaceAccess(
  workspaceId: string,
  userId: string,
  minRole: Role = 'member'
) {
  const membership = await getMembership(workspaceId, userId)
  if (!membership) {
    throw new AuthError('You do not have access to this workspace', 403)
  }
  if (ROLE_RANK[membership.role as Role] < ROLE_RANK[minRole]) {
    throw new AuthError('Insufficient permissions for this action', 403)
  }
  return membership
}
