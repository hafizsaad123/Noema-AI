#!/usr/bin/env node
// Provision the Supabase Postgres schema: `npm run db:push:pg`.
//
// Wraps `prisma db push --schema prisma/schema.prisma`. DDL must not run
// through the transaction pooler (pgbouncer), so the session-mode URL
// (port 5432, no pooler params) is derived from DATABASE_URL and used for
// the push. Reads the Postgres URL from (first match wins):
//   - the SUPABASE_DATABASE_URL environment variable
//   - DATABASE_URL in .env.local / .env
//   - the DATABASE_URL environment variable
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function loadPostgresUrl() {
  if (process.env.SUPABASE_DATABASE_URL) return process.env.SUPABASE_DATABASE_URL
  if (process.env.DATABASE_URL && /^postgres(ql)?:\/\//i.test(process.env.DATABASE_URL)) {
    return process.env.DATABASE_URL
  }
  for (const f of ['.env.local', '.env']) {
    const p = path.join(root, f)
    if (!existsSync(p)) continue
    const m = readFileSync(p, 'utf8').match(/^\s*DATABASE_URL\s*=\s*"?([^"#\r\n]+)"?/m)
    const value = m?.[1]?.trim()
    if (value && /^postgres(ql)?:\/\//i.test(value)) return value
  }
  return null
}

const poolerUrl = loadPostgresUrl()
if (!poolerUrl) {
  console.error(
    '[db:push:pg] No Postgres DATABASE_URL found. Put the Supabase pooler connection string\n' +
      '(Supabase dashboard → Connect → Transaction pooler, with ?pgbouncer=true&connection_limit=1)\n' +
      'in .env as DATABASE_URL — or export SUPABASE_DATABASE_URL — then rerun.'
  )
  process.exit(1)
}

// Transaction pooler (6543) → session pooler (5432), pooler params stripped.
const directUrl = poolerUrl
  .replace(/(:6543)(?=[/?]|$)/, ':5432')
  .replace(/\?pgbouncer=true(&|$)/i, '?')
  .replace(/&connection_limit=\d+/i, '')
  .replace(/[?&]$/, '')

console.log(`[db:push:pg] provisioning schema via the session pooler: ${directUrl.replace(/:[^:@/]+@/, ':***@')}`)

const prismaBin = path.join(root, 'node_modules', '.bin', 'prisma')
const result = spawnSync(prismaBin, ['db', 'push', '--schema', 'prisma/schema.prisma'], {
  stdio: 'inherit',
  cwd: root,
  env: { ...process.env, DATABASE_URL: directUrl },
})
process.exit(result.status ?? 0)
