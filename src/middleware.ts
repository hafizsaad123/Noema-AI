// NOEMA middleware — document requests only.
//
// The REST API is served by the Netlify Function (src/server/**), which owns
// its own CORS handling (src/server/router.ts), so /api is no longer matched
// here. For document requests this keeps the Supabase session-refresh wiring
// from the official Supabase Next.js integration guide
// (src/utils/supabase/middleware.ts). Inert for now: Noema authenticates via
// its own session API, so there are no Supabase auth cookies to refresh yet.
// The wiring is in place for when Supabase Auth is adopted.
import { type NextRequest, NextResponse } from 'next/server'
import { createClient as createSupabaseResponse } from '@/utils/supabase/middleware'

export async function middleware(request: NextRequest) {
  // Supabase session refresh for document requests (see header comment).
  return createSupabaseResponse(request)
}

export const config = {
  // Run on document requests; skip Next internals, static assets and the
  // (proxied) API — the API host handles its own CORS and sessions.
  matcher: [
    '/((?!_next/static|_next/image|api/|api|icon.png|robots.txt|brand/|downloads/).*)',
  ],
}
