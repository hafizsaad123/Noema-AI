import type { NextConfig } from "next";

// One build target, one codebase:
//
//   1. NEXT_WEB=1 (scripts/build-web.mjs) — the pre-rendered static web
//      frontend for Netlify: `output: "export"` into ./out. The app is a
//      hash-routed SPA, so the whole product pre-renders. The REST API is
//      NOT part of this build — it runs as a Neon Function (neon.ts,
//      src/server/**) against Supabase Postgres, and the deployed frontend
//      calls it cross-origin via NEXT_PUBLIC_API_URL (netlify.toml).
//
//   2. Local dev (next dev) — the SPA only. API calls are rewritten to the
//      local `neon dev` instance of the SAME function the backend deploys
//      (see the rewrites below), so local dev runs the exact API code that
//      ships to Neon.
const isStaticWeb = process.env.NEXT_WEB === "1";

const nextConfig: NextConfig = isStaticWeb
  ? {
      output: "export",
      images: { unoptimized: true },
      typescript: {
        ignoreBuildErrors: true,
      },
      reactStrictMode: false,
    }
  : {
      typescript: {
        ignoreBuildErrors: true,
      },
      reactStrictMode: false,
      // Local dev: proxy the API to the Neon Function dev server (`neon dev`,
      // pinned to port 8787 in neon.ts). The proxy runs server-side, so the
      // browser only ever talks to this origin — same-origin auth (cookies)
      // keeps working locally.
      async rewrites() {
        const api = process.env.LOCAL_API_URL ?? "http://127.0.0.1:8787";
        return {
          beforeFiles: [
            { source: "/api", destination: `${api}/api` },
            { source: "/api/:path*", destination: `${api}/api/:path*` },
          ],
          afterFiles: [],
          fallback: [],
        };
      },
    };

export default nextConfig;
