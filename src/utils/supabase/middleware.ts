// Supabase middleware client (from the official Supabase Next.js guide).
// Used by src/middleware.ts to keep Supabase auth sessions refreshed on
// document requests.
import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const createClient = (request: NextRequest) => {
  // Create an unmodified response
  let supabaseResponse = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabase = createServerClient(
    supabaseUrl!,
    supabaseKey!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({
            request,
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    },
  );

  // Note: the Supabase guide calls `await supabase.auth.getUser()` here to
  // refresh sessions. Noema currently authenticates through its own session
  // API (httpOnly cookie + Bearer token), so there is no Supabase auth
  // session to refresh yet — this client is wired and ready for the day
  // Supabase Auth is adopted, per the integration guide.
  void supabase

  return supabaseResponse
};
