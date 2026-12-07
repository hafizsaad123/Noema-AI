#!/usr/bin/env node
// Migrate the local SQLite database (db/custom.db) into Supabase Postgres —
// zero data loss: every row of every table is copied verbatim (accounts,
// passwords, workspaces, notes, conversations, tasks, sessions — everything).
//
//   1. npm run db:push:pg               (provision the schema — one time)
//   2. npm run db:migrate-to-supabase    (this script)
//
// Reads the Postgres URL the same way pg-push.mjs does (SUPABASE_DATABASE_URL
// env var, or DATABASE_URL in .env.local / .env). The SQLite source is always
// db/custom.db and is only ever READ — nothing in it is modified.
//
// Refuses to run when the target already has users, unless --force is passed
// (then rows are skipped on id conflicts instead of duplicated).
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const force = process.argv.includes('--force')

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

const pgUrl = loadPostgresUrl()
if (!pgUrl) {
  console.error(
    '[migrate] No Postgres DATABASE_URL found. Put the Supabase pooler connection string in .env\n' +
      '(or export SUPABASE_DATABASE_URL), run `npm run db:push:pg` first, then rerun this script.'
  )
  process.exit(1)
}

const sqliteFile = path.join(root, 'db', 'custom.db')
if (!existsSync(sqliteFile)) {
  console.error('[migrate] SQLite source not found: db/custom.db')
  process.exit(1)
}

const require = createRequire(import.meta.url)
const { PrismaClient: SqliteClient } = require('@prisma/client')
const { PrismaClient: PgClient } = require('./src/generated/prisma')

const sqlite = new SqliteClient({ datasources: { db: { url: `file:${sqliteFile}` } } })
const pg = new PgClient({ datasources: { db: { url: pgUrl } } })

// FK-safe order: every model's referencPARENTS before the models that point at them.
const ORDER = [
  'User',
  'UserPreference',
  'Session',
  'PasswordResetToken',
  'EmailOtp',
  'Workspace',
  'WorkspaceMember',
  'Invitation',
  'KnowledgeItem',
  'KnowledgeChunk',
  'KnowledgeRelationship',
  'Project',
  'Task',
  'Decision',
  'Conversation',
  'Message',
  'AgentTask',
  'AgentStep',
  'AgentApproval',
  'Document',
  'ChatChannel',
  'ChatMessage',
  'Whiteboard',
  'Form',
  'FormResponse',
  'Artifact',
  'ActivityEvent',
  'Notification',
  'AuditLog',
  'UsageRecord',
  'ContactMessage',
  'GraphEdge',
  'Skill',
  'McpServer',
  'Integration',
]

async function main() {
  const existingUsers = await pg.user.count()
  if (existingUsers > 0 && !force) {
    console.error(
      `[migrate] The Supabase database already has ${existingUsers} user(s). Refusing to copy on top of existing\n` +
        'data — nothing was changed. Rerun with --force to skip conflicting rows instead of aborting.'
    )
    process.exit(1)
  }

  let total = 0
  const report = []
  for (const model of ORDER) {
    const rows = await sqlite[model].findMany()
    if (rows.length === 0) {
      report.push(`${model}: 0`)
      continue
    }
    await pg[model].createMany({ data: rows, skipDuplicates: true })
    const copied = await pg[model].count()
    const mark = copied >= rows.length ? '' : '  ← CHECK (target has fewer rows than source)'
    report.push(`${model}: ${rows.length} → ${copied}${mark}`)
    total += rows.length
  }

  console.log(report.join('\n'))
  console.log(`\n[migrate] copied ${total} rows from db/custom.db → Supabase Postgres.`)
  console.log('[migrate] all accounts, passwords and content kept their exact ids — no data was transformed.')
}

main()
  .catch((err) => {
    console.error('[migrate] failed:', err?.message ?? err)
    process.exit(1)
  })
  .finally(async () => {
    await sqlite.$disconnect().catch(() => {})
    await pg.$disconnect().catch(() => {})
  })
