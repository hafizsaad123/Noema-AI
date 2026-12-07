// Shared API helpers for NOEMA route handlers.
//
// Plain web-standard Response objects — the same handlers run as a Netlify
// Function in production (see src/server/router.ts), not only inside a Next
// server, so nothing here may depend on next/server.
import { AuthError } from './auth'

export function ok<T>(data: T, init?: number) {
  return Response.json(data, { status: init ?? 200 })
}

export function fail(message: string, status = 400, extra?: Record<string, unknown>) {
  return Response.json({ error: message, ...extra }, { status })
}

/** Wrap a handler with uniform error handling. */
export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn()
  } catch (err) {
    if (err instanceof AuthError) {
      return fail(err.message, err.status)
    }
    console.error('[noema-api]', err)
    const message =
      err instanceof Error ? err.message : 'An unexpected error occurred'
    return fail(message, 500)
  }
}

/** Simple in-memory rate limiter (per-process). */
const buckets = new Map<string, { count: number; reset: number }>()

export function rateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now()
  const b = buckets.get(key)
  if (!b || b.reset < now) {
    buckets.set(key, { count: 1, reset: now + windowMs })
    return true
  }
  b.count++
  return b.count <= max
}

export function clientKey(req: Request, scope: string): string {
  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    req.headers.get('x-real-ip') ??
    'local'
  return `${scope}:${ip}`
}

export async function readJSON<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T
  } catch {
    throw new Error('Invalid JSON body')
  }
}
