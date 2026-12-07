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
//
// Netlify re-bundles index.mjs with its own esbuild pass, which cannot trace
// runtime-computed engine paths, so the staged engines may land anywhere in
// the function archive — next to the bundle, at the archive root, or at their
// repo-relative path (netlify.toml included_files copies them to all of
// those). Search every plausible location before giving up.
import { existsSync } from 'node:fs'
import { arch } from 'node:os'
import path from 'node:path'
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

// Directories the staged engines may live in, in likelihood order:
//   - next to this module (the normal layout: staged beside index.mjs, and
//     wherever Netlify's re-bundle places the entry point)
//   - the archive root (cwd on AWS Lambda is the extraction root, /var/task)
//   - the repo-relative locations the included_files patterns in
//     netlify.toml copy into the archive with their paths preserved
function engineSearchDirs(): string[] {
  const dirs: string[] = []
  try {
    dirs.push(path.dirname(fileURLToPath(import.meta.url)))
  } catch {
    // import.meta.url unavailable in this runtime — cwd candidates suffice
  }
  const cwd = process.cwd()
  dirs.push(
    cwd,
    path.join(cwd, 'netlify', 'functions', 'api'),
    path.join(cwd, 'src', 'generated', 'prisma'),
  )
  return [...new Set(dirs)]
}

if (/^(postgres(ql)?|prisma):\/\//i.test(process.env.DATABASE_URL ?? '')) {
  if (!process.env.PRISMA_QUERY_ENGINE_LIBRARY) {
    candidateLoop: for (const name of ENGINE_CANDIDATES[arch()] ?? []) {
      for (const dir of engineSearchDirs()) {
        const engine = path.join(dir, name)
        if (existsSync(engine)) {
          process.env.PRISMA_QUERY_ENGINE_LIBRARY = engine
          break candidateLoop
        }
      }
    }
  }
}
