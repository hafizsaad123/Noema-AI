// Supabase browser client (from the official Supabase Next.js guide).
// Client-side only — use in client components when adopting Supabase Auth.
import { createBrowserClient } from "@supabase/ssr";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const createClient = () =>
  createBrowserClient(
    supabaseUrl!,
    supabaseKey!,
    {
      auth: {
        // Noema authenticates through its own session API (httpOnly cookie +
        // Bearer token); these helpers stay wired for the optional Supabase
        // Auth adoption (e.g. re-enabling "Continue with Google"). With the
        // built-in URL detector off, any OAuth callback is handled explicitly
        // and deterministically by the app when that day comes.
        detectSessionInUrl: false,
      },
    },
  );
