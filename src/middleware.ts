// NOEMA edge middleware.
//
// Two responsibilities, split by path:
//
//   1. `/api/*` — CORS. The product frontend is pre-rendered and hosted on
//      Netlify while the REST API runs on the backend host (Render), so API
//      requests are cross-origin. Browsers send an OPTIONS preflight before
//      JSON POSTs with an Authorization header — answer it here, and attach
//      the CORS headers to every API response.
//
//   2. Document requests — the Supabase session-refresh wiring from the
//      official Supabase Next.js integration guide (src/utils/supabase/
//      middleware.ts). Inert for now: Noema authenticates via its own
//      session API, so there are no Supabase auth cookies to refresh yet.
//      The wiring is in place for when Supabase Auth is adopted.
import { type NextRequest, NextResponse } from 'next/server'
import { createClient as createSupabaseResponse } from '@/utils/supabase/middleware'

// Comma-separated allow-list of origins allowed to call the API, or "*" (dev).
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN ?? '*'

function corsHeaders(): Record<string, string> {
  return {
    'access-control-allow-origin': ALLOWED_ORIGIN,
    'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'access-control-allow-headers': 'authorization,content-type,x-requested-with',
    'access-control-expose-headers': 'content-disposition',
    'access-control-max-age': '86400',
    vary: 'origin',
  }
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (pathname.startsWith('/api')) {
    if (request.method === 'OPTIONS') {
      return new NextResponse(null, { status: 204, headers: corsHeaders() })
    }
    const response = NextResponse.next()
    for (const [key, value] of Object.entries(corsHeaders())) {
      response.headers.set(key, value)
    }
    return response
  }

  // Supabase session refresh for document requests (see header comment).
  return createSupabaseResponse(request)
}

export const config = {
  // Run on everything except Next internals and static public assets.
  matcher: ['/((?!_next/static|_next/image|icon.png|robots.txt|brand/|downloads/).*)'],
}
