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
        // Noema handles the OAuth callback itself: the SPA is hash-routed, so
        // after Google comes back to "/?code=..." the google.tsx callback runs
        // the PKCE exchange explicitly and bridges the Supabase session into
        // the Noema session. Turning the built-in detector off keeps that
        // flow (and the URL cleanup) fully deterministic.
        detectSessionInUrl: false,
      },
    },
  );
