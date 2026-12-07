// Prisma client for the NOEMA API.
//
// Two generated clients, selected at runtime by DATABASE_URL — both are
// imported statically (esbuild without code splitting leaves dynamic imports
// unresolved; static imports make the whole API one deterministic bundle):
//
//   - file:* (SQLite, local dev) — generated from prisma/schema.sqlite.prisma
//     into node_modules/.prisma/client (`import from '@prisma/client'`,
//     `npm run db:generate`). Its query engine resolves from node_modules.
//
//   - postgres:// (Supabase Postgres — the Netlify Function in production) —
//     generated from prisma/schema.prisma into src/generated/prisma
//     (`npm run db:generate:pg`), committed with the Prisma query engines
//     for every host the function boots on (scripts/build-api.mjs stages
//     them next to the bundle; src/server/engine-path.ts points
//     PRISMA_QUERY_ENGINE_LIBRARY at the matching one before this module
//     evaluates).
//
// Both clients expose the identical model surface (the schemas mirror each
// other), so the app is provider-agnostic.
import { PrismaClient as PostgresClient } from '@/generated/prisma'
import { PrismaClient as SqliteClient } from '@prisma/client'

type NoemaClient = PostgresClient & SqliteClient

export function isPostgresUrl(url: string | undefined): boolean {
  return Boolean(url && /^(postgres(ql)?|prisma):\/\//i.test(url.trim()))
}

const globalForPrisma = globalThis as unknown as {
  noemaDb?: NoemaClient
}

function createDb(): NoemaClient {
  // Production: only errors/warnings — never full query logs (log hygiene).
  const log =
    process.env.NODE_ENV === 'production'
      ? (['warn', 'error'] as const)
      : (['query', 'warn', 'error'] as const)
  const opts = { log: [...log] } as never
  return (
    isPostgresUrl(process.env.DATABASE_URL)
      ? new PostgresClient(opts)
      : new SqliteClient(opts)
  ) as NoemaClient
}

export const db: NoemaClient =
  globalForPrisma.noemaDb ?? ((globalForPrisma.noemaDb = createDb()), globalForPrisma.noemaDb)
