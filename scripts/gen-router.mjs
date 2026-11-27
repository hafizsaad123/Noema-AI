#!/usr/bin/env node
// Generates src/server/router.ts — the portable API router used by BOTH the
// Neon Function (production) and local dev (via next.config rewrites to the
// `neon dev` server). Scans src/server/routes/**/route.ts (the Next.js App
// Router API handlers, kept verbatim) and emits the import table.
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
 *   - Neon Function (production): exported from src/server/neon-function.ts
 *   - Local dev: the Next dev server rewrites /api/* here (next.config.ts),
 *     pointing at the 'neon dev' instance of the same function.
 */
export async function handleApiRequest(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders() })
  }

  const url = new URL(request.url)
  const path = url.pathname.replace(/^\\/api/, '').replace(/^\\/+/, '')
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
    const message = err instanceof Error ? err.message : 'An unexpected error occurred'
    response = jsonError(message, 500)
  }
  return withRouteHeaders(response, ctx.setCookies)
}
`

writeFileSync(outFile, output)
console.log(`[gen-router] wrote ${outFile} with ${files.length} routes`)
