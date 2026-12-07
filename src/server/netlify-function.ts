// NOEMA API — the Netlify Function entry (Backend: Netlify Functions).
//
// The whole REST API (src/server/routes/**, dispatched by src/server/router.ts)
// is deployed as this single Netlify Function next to the static SPA in ./out —
// one site, one origin: https://ainoema.netlify.app. The SPA calls /api/* on
// its own origin and netlify.toml rewrites /api/* here, so auth cookies work
// (SameSite=Lax, same origin) alongside the Bearer token. The database is
// Supabase Postgres via DATABASE_URL (see netlify.toml + DEPLOY.md).
//
// Import order matters: './engine-path' must load FIRST — it points
// PRISMA_QUERY_ENGINE_LIBRARY at the Prisma engine staged next to this bundle
// (see scripts/build-api.mjs) before the router (and with it Prisma)
// evaluates. All imports are static (esbuild without splitting leaves
// dynamic imports unresolved), so the whole API is one deterministic
// index.mjs.
import './engine-path'
import { handleApiRequest } from './router'

// Netlify Functions v2 handler: a plain (request, context) => Response —
// context is unused because the router owns everything (CORS, sessions,
// SSE streaming).
const handler = async (request: Request): Promise<Response> =>
  handleApiRequest(request)

export default handler
