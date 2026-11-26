import type { NextConfig } from "next";

// Two build targets, one codebase:
//
//   1. NEXT_WEB=1 (scripts/build-web.mjs) — the pre-rendered static web
//      frontend for Netlify: `output: "export"` into ./out. The app is a
//      hash-routed SPA, so the whole product pre-renders; the API routes and
//      middleware are moved aside by the build script because they live on
//      the API host (Render).
//
//   2. Default (no env) — the full app with API routes + middleware: the
//      backend host (Render, via `npm run build:api`) and local dev. The
//      sandbox's standalone production build sets NEXT_OUTPUT_STANDALONE=1.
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
      ...(process.env.NEXT_OUTPUT_STANDALONE === "1"
        ? { output: "standalone" as const }
        : {}),
      // Optional separate build directory (e.g. running a second instance of
      // the app for testing without disturbing the primary .next).
      ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
      typescript: {
        ignoreBuildErrors: true,
      },
      reactStrictMode: false,
      // Document parsers must run as real Node modules (pdfjs-dist resolves
      // its worker at runtime — bundling breaks it). Keep them external so
      // the ingestion pipeline can parse PDFs server-side.
      serverExternalPackages: ["pdf-parse", "pdfjs-dist", "mammoth", "xlsx", "jszip"],
    };

export default nextConfig;
