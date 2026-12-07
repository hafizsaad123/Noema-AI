#!/usr/bin/env node
// Generates src/server/router.ts — the portable API router used by BOTH the
// Netlify Function (production) and local dev (via next.config rewrites to
// the api-server running the same production bundle). Scans
// src/server/routes/**/route.ts (the Next.js App Router API handlers, kept
// verbatim) and emits the import table.
//
// Run after adding/removing/moving API routes: `node scripts/gen-router.mjs`.
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const routesDir = join(process.cwd(), 'src', 'server', 'routes')
const outFile = join(process.cwd(), 'src', 'server', 'router.ts')

function walk(dir, acc = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) walk(full, acc)
    else if (entry === 'route.ts') acc.push(full)
  }
  return acc
}

const files = walk(routesDir).sort()
const lines = []
const table = []

for (const file of files) {
  const rel = relative(routesDir, file).split(sep).join('/')
  const withoutFile = rel.replace(/\/route\.ts$/, '').replace(/^route\.ts$/, '')
  const segments = withoutFile === '' ? [] : withoutFile.split('/')
  const ident =
    'r' +
    segments
      .map((s) =>
        s
          .replace(/\[\.\.\.(.+)\]/g, '$1_all')
          .replace(/\[(.+)\]/g, '$1')
          .replace(/[^a-zA-Z0-9_$]/g, '_')
      )
      .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
      .join('') +
    'Route'
  const importPath = '@/server/routes/' + (withoutFile === '' ? 'route' : withoutFile + '/route')
  lines.push(`import * as ${ident} from '${importPath}'`)
  // Pattern entries: static segments stay; [param] becomes ':param'; [...x] becomes '*x'.
  const pattern = segments.map((s) => {
    const rest = s.match(/^\[\.\.\.(.+)\]$/)
    if (rest) return `*${rest[1]}`
    const param = s.match(/^\[(.+)\]$/)
    if (param) return `:${param[1]}`
    return s
  })
  table.push(`  { pattern: ${JSON.stringify(pattern)}, module: ${ident} },`)
}

const banner = readFileSync(join(process.cwd(), 'scripts', 'router-template-head.txt'), 'utf8')

const output = `${banner}
// ---------------------------------------------------------------------------
// AUTO-GENERATED import table — regenerate with 'node scripts/gen-router.mjs'.
// Do not edit the imports or the routes table by hand.
// ---------------------------------------------------------------------------

${lines.join('\n')}

export interface RouteModule {
  GET?: (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response> | Response
  POST?: (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response> | Response
  PUT?: (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response> | Response
  PATCH?: (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response> | Response
  DELETE?: (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response> | Response
  HEAD?: (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response> | Response
}

const routes: { pattern: string[]; module: RouteModule }[] = [
${table.join('\n')}
]

// ---------------------------------------------------------------------------
// Matching + dispatch
// ---------------------------------------------------------------------------

function matchRoute(segments: string[]): { module: RouteModule; params: Record<string, string> } | null {
  for (const route of routes) {
    const params = matchPattern(route.pattern, segments)
    if (params) return { module: route.module, params }
  }
  return null
}

function matchPattern(pattern: string[], segments: string[]): Record<string, string> | null {
  const params: Record<string, string> = {}
  for (let i = 0; i < pattern.length; i++) {
    const p = pattern[i]
    if (p.startsWith('*')) {
      // Catch-all: the rest of the path (may be empty).
      params[p.slice(1)] = segments.slice(i).map((s) => decodeURIComponent(s)).join('/')
      return params
    }
    const seg = segments[i]
    if (seg === undefined) return null
    if (p.startsWith(':')) {
      params[p.slice(1)] = decodeURIComponent(seg)
    } else if (p !== seg) {
      return null
    }
  }
  // Pattern fully consumed — reject trailing segments.
  if (segments.length > pattern.length) return null
  return params
}

const METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'])

function corsHeaders(): Record<string, string> {
  const allowed = process.env.ALLOWED_ORIGIN?.trim() || 'https://ainoema.netlify.app'
  return {
    'access-control-allow-origin': allowed,
    'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'access-control-allow-headers': 'authorization,content-type,x-requested-with',
    'access-control-expose-headers': 'content-disposition',
    'access-control-max-age': '86400',
    vary: 'origin',
  }
}

function jsonError(message: string, status: number): Response {
  return Response.json({ error: message }, { status })
}

/** Merge CORS headers and queued Set-Cookie values into a response (streams preserved). */
function withRouteHeaders(res: Response, setCookies: string[]): Response {
  const headers = new Headers(res.headers)
  for (const [key, value] of Object.entries(corsHeaders())) {
    headers.set(key, value)
  }
  for (const cookie of setCookies) {
    headers.append('set-cookie', cookie)
  }
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
}

/**
 * The portable API entry point. Serves every handler under src/server/routes:
 *   - Netlify Function (production): exported from src/server/netlify-function.ts
 *     (netlify.toml rewrites /api/* to the function's mount — the mount path
 *     shape is normalized below either way)
 *   - Local dev: the Next dev server rewrites /api/* to the local api-server
 *     (scripts/api-server.mjs serving the same bundle on port 8787).
 */
export async function handleApiRequest(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() })
  }

  // Same-origin on Netlify now — but keep the CORS headers so the API can
  // also be consumed cross-origin if it is ever split out again.
  if (!process.env.DATABASE_URL) {
    return withRouteHeaders(jsonError(MISCONFIGURED_DB_MESSAGE, 503), [])
  }

  const url = new URL(request.url)
  // Normalize the mount path: the API is reached as /api/* in local dev
  // (Next rewrites) and either /api/* or / .netlify/functions/api/* on
  // Netlify (the rewrite shape depends on how the function was invoked).
  const path = url.pathname
    .replace(/^\\/\\.netlify\\/functions\\/[^/]+(?=\\/|$)/, '')
    .replace(/^\\/api(?=\\/|$)/, '')
    .replace(/^\\/+/, '')
  const segments = path === '' ? [] : path.split('/').filter((s) => s.length > 0)
  // Trailing-slash variants: /api/foo/ and /api/foo both match.
  const cleaned = segments.length > 0 && url.pathname.endsWith('/') ? segments.slice(0, -1) : segments
  const match = matchRoute(cleaned)
  if (!match) return withRouteHeaders(jsonError('Not found', 404), [])

  const method = request.method.toUpperCase()
  if (!METHODS.has(method)) {
    return withRouteHeaders(jsonError(\`Method \${method} not allowed\`, 405), [])
  }
  // HEAD falls back to GET (the runtime drops the body).
  const handler = (match.module as Record<string, unknown>)[method] ?? (method === 'HEAD' ? match.module.GET : undefined)
  if (typeof handler !== 'function') {
    return withRouteHeaders(jsonError(\`Method \${method} not allowed\`, 405), [])
  }

  const ctx = { request, setCookies: [] as string[] }
  let response: Response
  try {
    response = await requestStorage.run(ctx, () =>
      (handler as (req: Request, hctx: { params: Promise<Record<string, string>> }) => Promise<Response>)(
        request,
        { params: Promise.resolve({ ...match.params }) }
      )
    )
  } catch (err) {
    console.error('[noema-api]', err)
    const friendly = databaseFailureMessage(err)
    response = jsonError(friendly ?? (err instanceof Error ? err.message : 'An unexpected error occurred'), friendly ? 503 : 500)
  }
  return withRouteHeaders(response, ctx.setCookies)
}

// ---------------------------------------------------------------------------
// Database misconfiguration — surfaced clearly instead of a vague 500.
// ---------------------------------------------------------------------------

const MISCONFIGURED_DB_MESSAGE =
  'Database is not connected. Set DATABASE_URL (the Supabase Postgres pooler connection string) in Netlify → Site configuration → Environment variables, then redeploy the site. See DEPLOY.md in the repo for the exact steps.'

const TABLES_MISSING_MESSAGE =
  'The database is connected but the tables are not created yet. Run "npm run db:push:pg" with DATABASE_URL in .env (or run supabase/schema.sql in the Supabase SQL editor) — DEPLOY.md Step 1.'

/** Map Prisma connection failures to the clear 503 setup message. */
function databaseFailureMessage(err: unknown): string | null {
  const anyErr = err as { error_code?: unknown; code?: unknown; message?: unknown }
  const code = String(anyErr?.error_code ?? anyErr?.code ?? '')
  // Tables/schema missing — the connection itself is fine.
  if (/^P20(21|22)$/.test(code)) return TABLES_MISSING_MESSAGE
  if (/^P10(01|02|03|07|08|10|11)$/.test(code)) return MISCONFIGURED_DB_MESSAGE
  const message = String(anyErr?.message ?? '')
  if (/does not exist in the current database|the table .+ does not exist/i.test(message)) return TABLES_MISSING_MESSAGE
  if (/can't reach database server|authentication failed|too many connections/i.test(message)) {
    return \`\${MISCONFIGURED_DB_MESSAGE} (server said: \${message.slice(0, 160)})\`
  }
  return null
}
`

writeFileSync(outFile, output)
console.log(`[gen-router] wrote ${outFile} with ${files.length} routes`)
