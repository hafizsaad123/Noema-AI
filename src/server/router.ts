// NOEMA portable API router — one router, two hosts.
//
// The REST API is served by a Netlify Function in production (Backend:
// Netlify Functions; see src/server/netlify-function.ts and netlify.toml)
// and by the same function's local api-server (scripts/api-server.mjs, the
// production bundle on port 8787) during development — the Next dev server
// rewrites /api/* to it (see next.config.ts). Both hosts dispatch through
// this module, so there is exactly one API implementation in the codebase.
//
// Handlers are the Next.js App Router API handlers, kept verbatim under
// src/server/routes/**/route.ts (they are plain web-standard
// (Request, { params }) => Response functions).
import { requestStorage } from './request-context'

// ---------------------------------------------------------------------------
// AUTO-GENERATED import table — regenerate with 'node scripts/gen-router.mjs'.
// Do not edit the imports or the routes table by hand.
// ---------------------------------------------------------------------------

import * as rActivityRoute from '@/server/routes/activity/route'
import * as rAgentsIdApproveRoute from '@/server/routes/agents/[id]/approve/route'
import * as rAgentsIdCancelRoute from '@/server/routes/agents/[id]/cancel/route'
import * as rAgentsIdRetryRoute from '@/server/routes/agents/[id]/retry/route'
import * as rAgentsIdRoute from '@/server/routes/agents/[id]/route'
import * as rAgentsRoute from '@/server/routes/agents/route'
import * as rAiCommandRoute from '@/server/routes/ai/command/route'
import * as rArtifactsIdRefineRoute from '@/server/routes/artifacts/[id]/refine/route'
import * as rArtifactsIdRoute from '@/server/routes/artifacts/[id]/route'
import * as rArtifactsGenerateRoute from '@/server/routes/artifacts/generate/route'
import * as rArtifactsRoute from '@/server/routes/artifacts/route'
import * as rAskActionRoute from '@/server/routes/ask/action/route'
import * as rAskRoute from '@/server/routes/ask/route'
import * as rAuthForgot_passwordRoute from '@/server/routes/auth/forgot-password/route'
import * as rAuthLoginRoute from '@/server/routes/auth/login/route'
import * as rAuthLogoutRoute from '@/server/routes/auth/logout/route'
import * as rAuthMeRoute from '@/server/routes/auth/me/route'
import * as rAuthRegisterRoute from '@/server/routes/auth/register/route'
import * as rAuthReset_passwordRoute from '@/server/routes/auth/reset-password/route'
import * as rChannelsIdMessagesRoute from '@/server/routes/channels/[id]/messages/route'
import * as rChannelsIdRoute from '@/server/routes/channels/[id]/route'
import * as rChannelsRoute from '@/server/routes/channels/route'
import * as rContactRoute from '@/server/routes/contact/route'
import * as rConversationsIdRoute from '@/server/routes/conversations/[id]/route'
import * as rConversationsIdSaveRoute from '@/server/routes/conversations/[id]/save/route'
import * as rConversationsRoute from '@/server/routes/conversations/route'
import * as rDashboardRoute from '@/server/routes/dashboard/route'
import * as rDecisionsIdRoute from '@/server/routes/decisions/[id]/route'
import * as rDecisionsRoute from '@/server/routes/decisions/route'
import * as rDocumentsIdRoute from '@/server/routes/documents/[id]/route'
import * as rDocumentsImportRoute from '@/server/routes/documents/import/route'
import * as rDocumentsRoute from '@/server/routes/documents/route'
import * as rFormsIdResponsesRoute from '@/server/routes/forms/[id]/responses/route'
import * as rFormsIdRoute from '@/server/routes/forms/[id]/route'
import * as rFormsRoute from '@/server/routes/forms/route'
import * as rGraphIdRoute from '@/server/routes/graph/[id]/route'
import * as rGraphAuto_connectRoute from '@/server/routes/graph/auto-connect/route'
import * as rGraphRoute from '@/server/routes/graph/route'
import * as rInboxRoute from '@/server/routes/inbox/route'
import * as rIntegrationsIdRoute from '@/server/routes/integrations/[id]/route'
import * as rIntegrationsRoute from '@/server/routes/integrations/route'
import * as rKnowledgeIdArchiveRoute from '@/server/routes/knowledge/[id]/archive/route'
import * as rKnowledgeIdFileRoute from '@/server/routes/knowledge/[id]/file/route'
import * as rKnowledgeIdPurgeRoute from '@/server/routes/knowledge/[id]/purge/route'
import * as rKnowledgeIdRestoreRoute from '@/server/routes/knowledge/[id]/restore/route'
import * as rKnowledgeIdRetryRoute from '@/server/routes/knowledge/[id]/retry/route'
import * as rKnowledgeIdRoute from '@/server/routes/knowledge/[id]/route'
import * as rKnowledgeRoute from '@/server/routes/knowledge/route'
import * as rKnowledgeUrlRoute from '@/server/routes/knowledge/url/route'
import * as rMcpIdCheckRoute from '@/server/routes/mcp/[id]/check/route'
import * as rMcpIdRoute from '@/server/routes/mcp/[id]/route'
import * as rMcpRoute from '@/server/routes/mcp/route'
import * as rMessagesIdFeedbackRoute from '@/server/routes/messages/[id]/feedback/route'
import * as rNotificationsReadRoute from '@/server/routes/notifications/read/route'
import * as rNotificationsRoute from '@/server/routes/notifications/route'
import * as rOnboardingRoute from '@/server/routes/onboarding/route'
import * as rOverviewRoute from '@/server/routes/overview/route'
import * as rProjectsIdRoute from '@/server/routes/projects/[id]/route'
import * as rProjectsRoute from '@/server/routes/projects/route'
import * as rPublicFormsSlugResponsesRoute from '@/server/routes/public/forms/[slug]/responses/route'
import * as rPublicFormsSlugRoute from '@/server/routes/public/forms/[slug]/route'
import * as rRoute from '@/server/routes/route'
import * as rSearchRoute from '@/server/routes/search/route'
import * as rSettingsDelete_accountRoute from '@/server/routes/settings/delete-account/route'
import * as rSettingsExportRoute from '@/server/routes/settings/export/route'
import * as rSettingsPreferencesRoute from '@/server/routes/settings/preferences/route'
import * as rSettingsProfileRoute from '@/server/routes/settings/profile/route'
import * as rSkillsIdRoute from '@/server/routes/skills/[id]/route'
import * as rSkillsIdUseRoute from '@/server/routes/skills/[id]/use/route'
import * as rSkillsRoute from '@/server/routes/skills/route'
import * as rTasksIdRoute from '@/server/routes/tasks/[id]/route'
import * as rTasksBulkRoute from '@/server/routes/tasks/bulk/route'
import * as rTasksExtractRoute from '@/server/routes/tasks/extract/route'
import * as rTasksReorderRoute from '@/server/routes/tasks/reorder/route'
import * as rTasksRoute from '@/server/routes/tasks/route'
import * as rTeamAcceptRoute from '@/server/routes/team/accept/route'
import * as rTeamLeaveRoute from '@/server/routes/team/leave/route'
import * as rTeamRoleRoute from '@/server/routes/team/role/route'
import * as rTeamRoute from '@/server/routes/team/route'
import * as rTrashRoute from '@/server/routes/trash/route'
import * as rUploadRoute from '@/server/routes/upload/route'
import * as rWhiteboardsIdRoute from '@/server/routes/whiteboards/[id]/route'
import * as rWhiteboardsRoute from '@/server/routes/whiteboards/route'
import * as rWorkspacesRoute from '@/server/routes/workspaces/route'
import * as rWorkspacesSwitchRoute from '@/server/routes/workspaces/switch/route'

export interface RouteModule {
  GET?: (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response> | Response
  POST?: (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response> | Response
  PUT?: (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response> | Response
  PATCH?: (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response> | Response
  DELETE?: (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response> | Response
  HEAD?: (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response> | Response
}

const routes: { pattern: string[]; module: RouteModule }[] = [
  { pattern: ["activity"], module: rActivityRoute },
  { pattern: ["agents",":id","approve"], module: rAgentsIdApproveRoute },
  { pattern: ["agents",":id","cancel"], module: rAgentsIdCancelRoute },
  { pattern: ["agents",":id","retry"], module: rAgentsIdRetryRoute },
  { pattern: ["agents",":id"], module: rAgentsIdRoute },
  { pattern: ["agents"], module: rAgentsRoute },
  { pattern: ["ai","command"], module: rAiCommandRoute },
  { pattern: ["artifacts",":id","refine"], module: rArtifactsIdRefineRoute },
  { pattern: ["artifacts",":id"], module: rArtifactsIdRoute },
  { pattern: ["artifacts","generate"], module: rArtifactsGenerateRoute },
  { pattern: ["artifacts"], module: rArtifactsRoute },
  { pattern: ["ask","action"], module: rAskActionRoute },
  { pattern: ["ask"], module: rAskRoute },
  { pattern: ["auth","forgot-password"], module: rAuthForgot_passwordRoute },
  { pattern: ["auth","login"], module: rAuthLoginRoute },
  { pattern: ["auth","logout"], module: rAuthLogoutRoute },
  { pattern: ["auth","me"], module: rAuthMeRoute },
  { pattern: ["auth","register"], module: rAuthRegisterRoute },
  { pattern: ["auth","reset-password"], module: rAuthReset_passwordRoute },
  { pattern: ["channels",":id","messages"], module: rChannelsIdMessagesRoute },
  { pattern: ["channels",":id"], module: rChannelsIdRoute },
  { pattern: ["channels"], module: rChannelsRoute },
  { pattern: ["contact"], module: rContactRoute },
  { pattern: ["conversations",":id"], module: rConversationsIdRoute },
  { pattern: ["conversations",":id","save"], module: rConversationsIdSaveRoute },
  { pattern: ["conversations"], module: rConversationsRoute },
  { pattern: ["dashboard"], module: rDashboardRoute },
  { pattern: ["decisions",":id"], module: rDecisionsIdRoute },
  { pattern: ["decisions"], module: rDecisionsRoute },
  { pattern: ["documents",":id"], module: rDocumentsIdRoute },
  { pattern: ["documents","import"], module: rDocumentsImportRoute },
  { pattern: ["documents"], module: rDocumentsRoute },
  { pattern: ["forms",":id","responses"], module: rFormsIdResponsesRoute },
  { pattern: ["forms",":id"], module: rFormsIdRoute },
  { pattern: ["forms"], module: rFormsRoute },
  { pattern: ["graph",":id"], module: rGraphIdRoute },
  { pattern: ["graph","auto-connect"], module: rGraphAuto_connectRoute },
  { pattern: ["graph"], module: rGraphRoute },
  { pattern: ["inbox"], module: rInboxRoute },
  { pattern: ["integrations",":id"], module: rIntegrationsIdRoute },
  { pattern: ["integrations"], module: rIntegrationsRoute },
  { pattern: ["knowledge",":id","archive"], module: rKnowledgeIdArchiveRoute },
  { pattern: ["knowledge",":id","file"], module: rKnowledgeIdFileRoute },
  { pattern: ["knowledge",":id","purge"], module: rKnowledgeIdPurgeRoute },
  { pattern: ["knowledge",":id","restore"], module: rKnowledgeIdRestoreRoute },
  { pattern: ["knowledge",":id","retry"], module: rKnowledgeIdRetryRoute },
  { pattern: ["knowledge",":id"], module: rKnowledgeIdRoute },
  { pattern: ["knowledge"], module: rKnowledgeRoute },
  { pattern: ["knowledge","url"], module: rKnowledgeUrlRoute },
  { pattern: ["mcp",":id","check"], module: rMcpIdCheckRoute },
  { pattern: ["mcp",":id"], module: rMcpIdRoute },
  { pattern: ["mcp"], module: rMcpRoute },
  { pattern: ["messages",":id","feedback"], module: rMessagesIdFeedbackRoute },
  { pattern: ["notifications","read"], module: rNotificationsReadRoute },
  { pattern: ["notifications"], module: rNotificationsRoute },
  { pattern: ["onboarding"], module: rOnboardingRoute },
  { pattern: ["overview"], module: rOverviewRoute },
  { pattern: ["projects",":id"], module: rProjectsIdRoute },
  { pattern: ["projects"], module: rProjectsRoute },
  { pattern: ["public","forms",":slug","responses"], module: rPublicFormsSlugResponsesRoute },
  { pattern: ["public","forms",":slug"], module: rPublicFormsSlugRoute },
  { pattern: [], module: rRoute },
  { pattern: ["search"], module: rSearchRoute },
  { pattern: ["settings","delete-account"], module: rSettingsDelete_accountRoute },
  { pattern: ["settings","export"], module: rSettingsExportRoute },
  { pattern: ["settings","preferences"], module: rSettingsPreferencesRoute },
  { pattern: ["settings","profile"], module: rSettingsProfileRoute },
  { pattern: ["skills",":id"], module: rSkillsIdRoute },
  { pattern: ["skills",":id","use"], module: rSkillsIdUseRoute },
  { pattern: ["skills"], module: rSkillsRoute },
  { pattern: ["tasks",":id"], module: rTasksIdRoute },
  { pattern: ["tasks","bulk"], module: rTasksBulkRoute },
  { pattern: ["tasks","extract"], module: rTasksExtractRoute },
  { pattern: ["tasks","reorder"], module: rTasksReorderRoute },
  { pattern: ["tasks"], module: rTasksRoute },
  { pattern: ["team","accept"], module: rTeamAcceptRoute },
  { pattern: ["team","leave"], module: rTeamLeaveRoute },
  { pattern: ["team","role"], module: rTeamRoleRoute },
  { pattern: ["team"], module: rTeamRoute },
  { pattern: ["trash"], module: rTrashRoute },
  { pattern: ["upload"], module: rUploadRoute },
  { pattern: ["whiteboards",":id"], module: rWhiteboardsIdRoute },
  { pattern: ["whiteboards"], module: rWhiteboardsRoute },
  { pattern: ["workspaces"], module: rWorkspacesRoute },
  { pattern: ["workspaces","switch"], module: rWorkspacesSwitchRoute },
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
    .replace(/^\/\.netlify\/functions\/[^/]+(?=\/|$)/, '')
    .replace(/^\/api(?=\/|$)/, '')
    .replace(/^\/+/, '')
  const segments = path === '' ? [] : path.split('/').filter((s) => s.length > 0)
  // Trailing-slash variants: /api/foo/ and /api/foo both match.
  const cleaned = segments.length > 0 && url.pathname.endsWith('/') ? segments.slice(0, -1) : segments
  const match = matchRoute(cleaned)
  if (!match) return withRouteHeaders(jsonError('Not found', 404), [])

  const method = request.method.toUpperCase()
  if (!METHODS.has(method)) {
    return withRouteHeaders(jsonError(`Method ${method} not allowed`, 405), [])
  }
  // HEAD falls back to GET (the runtime drops the body).
  const handler = (match.module as Record<string, unknown>)[method] ?? (method === 'HEAD' ? match.module.GET : undefined)
  if (typeof handler !== 'function') {
    return withRouteHeaders(jsonError(`Method ${method} not allowed`, 405), [])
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
    return `${MISCONFIGURED_DB_MESSAGE} (server said: ${message.slice(0, 160)})`
  }
  return null
}
