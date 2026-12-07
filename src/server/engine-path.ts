// Prisma engine path wiring — MUST be the first import of the function entry
// (src/server/netlify-function.ts) so it runs before any Prisma client module
// evaluates.
//
// The API bundle runs in two places: Netlify Functions (AWS Lambda, x86_64)
// in production and the local dev box (linux-arm64 here) during development.
// scripts/build-api.mjs stages every engine the generated client ships
// (src/generated/prisma/) next to the bundle, and the archive is extracted
// with this module inlined into the root index.mjs — so the engines live
// next to this module's own URL. Point PRISMA_QUERY_ENGINE_LIBRARY at the
// one matching the running OS, but ONLY when the Postgres client is in use
// (production, DATABASE_URL=postgres://); local dev (SQLite) resolves its own
// native engine from node_modules.
import { existsSync } from 'node:fs'
import { arch } from 'node:os'
import { fileURLToPath } from 'node:url'

// Candidate engines for the current architecture, most-compatible first.
// Debian targets cover the glibc/openssl-3 Lambda runtimes; the rhel target
// is the fallback for RHEL-family images.
const ENGINE_CANDIDATES: Record<string, string[]> = {
  arm64: ['libquery_engine-linux-arm64-openssl-3.0.x.so.node'],
  x64: [
    'libquery_engine-debian-openssl-3.0.x.so.node',
    'libquery_engine-rhel-openssl-3.0.x.so.node',
    'libquery_engine-linux-arm64-openssl-3.0.x.so.node',
  ],
}

if (/^(postgres(ql)?|prisma):\/\//i.test(process.env.DATABASE_URL ?? '')) {
  if (!process.env.PRISMA_QUERY_ENGINE_LIBRARY) {
    for (const name of ENGINE_CANDIDATES[arch()] ?? []) {
      const engine = new URL(`./${name}`, import.meta.url)
      if (existsSync(fileURLToPath(engine))) {
        process.env.PRISMA_QUERY_ENGINE_LIBRARY = fileURLToPath(engine)
        break
      }
    }
  }
}
