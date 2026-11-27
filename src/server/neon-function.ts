// NOEMA API — the Neon Function entry (Backend: Neon.tech).
//
// The whole REST API (src/server/routes/**, dispatched by src/server/router.ts)
// is deployed as this single long-running function on the Neon project
// (lingering-grass-19544530, branch "production"). The frontend (Netlify)
// calls it cross-origin with the URL baked in as NEXT_PUBLIC_API_URL; the
// database is Supabase Postgres via DATABASE_URL (see neon.ts).
//
// Import order matters: './engine-path' must load FIRST — it points
// PRISMA_QUERY_ENGINE_LIBRARY at the arm64 Prisma engine staged next to this
// bundle (see neon/bundle-api.mjs) before the router (and with it Prisma)
// evaluates. All imports are static (esbuild without splitting leaves
// dynamic imports unresolved), so the whole API is one deterministic
// index.mjs.
import './engine-path'
import { handleApiRequest } from './router'

const handler = {
  fetch: (request: Request): Promise<Response> => handleApiRequest(request),
}

export default handler
