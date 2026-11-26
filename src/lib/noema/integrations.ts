// NOEMA integrations — workspace services & connectors.
//
// Builtin rows mirror real pipeline capabilities in this deployment and, where
// marked `controlsPipeline`, actually gate agent behavior (web-research toggles
// the Research workflow's web steps). Custom rows are user-registered external
// systems surfaced to Noema AI as awareness context. Only what is genuinely
// wired is presented as connectable — the catalog stays truthful.
import { db } from '@/lib/db'

export interface BuiltinConnector {
  key: string
  name: string
  description: string
  category: string
  capabilities: string[]
  usedBy: string[]
  /** Core capability that cannot be switched off (e.g. page capture). */
  alwaysOn?: boolean
  /** Disconnecting changes real pipeline behavior. */
  controlsPipeline?: boolean
}

/**
 * The truthful builtin catalog. Everything listed here is implemented and
 * active in this deployment.
 */
export const BUILTIN_CONNECTORS: BuiltinConnector[] = [
  {
    key: 'web-research',
    name: 'Web research',
    description:
      'Live web search and page reading with source attribution. Powers the Research workflow — disconnect it and agents fall back to workspace knowledge only.',
    category: 'Research',
    capabilities: ['Web search', 'Page extraction', 'Source attribution'],
    usedBy: ['Research workflow', 'Agent pipeline'],
    controlsPipeline: true,
  },
  {
    key: 'url-capture',
    name: 'Web page capture',
    description: 'Save any web page into your knowledge library with automatic readable-text extraction.',
    category: 'Capture',
    capabilities: ['URL ingestion', 'Readable extraction'],
    usedBy: ['Knowledge library', 'Add knowledge'],
    alwaysOn: true,
  },
]

export const CONNECTOR_CATEGORIES = [
  'Research',
  'Capture',
  'Import',
  'Communication',
  'Meetings',
  'Analytics',
  'Other',
] as const

/** Look up the builtin catalog entry for a key. */
export function builtinFor(key: string): BuiltinConnector | undefined {
  return BUILTIN_CONNECTORS.find((c) => c.key === key)
}

/**
 * Seed the builtin connectors for a workspace the first time integrations
 * are listed. Idempotent — concurrent requests upsert the same keys.
 */
export async function seedWorkspaceIntegrations(workspaceId: string, userId: string) {
  const count = await db.integration.count({ where: { workspaceId } })
  if (count > 0) return
  for (const c of BUILTIN_CONNECTORS) {
    await db.integration
      .upsert({
        where: { workspaceId_key: { workspaceId, key: c.key } },
        create: {
          workspaceId,
          userId,
          key: c.key,
          name: c.name,
          description: c.description,
          category: c.category,
          source: 'builtin',
          status: 'connected',
          enabled: true,
        },
        update: {},
      })
      .catch(() => undefined)
  }
}

/** Lowercase-hyphen key derived from a connector name. */
export function connectorSlug(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return slug || 'connector'
}

/** Ensure key uniqueness within a workspace by suffixing -2, -3, … */
export async function uniqueConnectorKey(workspaceId: string, base: string, excludeId?: string) {
  let candidate = base
  let n = 2
  for (;;) {
    const clash = await db.integration.findFirst({
      where: { workspaceId, key: candidate, ...(excludeId ? { NOT: { id: excludeId } } : {}) },
      select: { id: true },
    })
    if (!clash) return candidate
    candidate = `${base}-${n++}`
  }
}

/**
 * Build the awareness-context suffix injected into Noema AI prompts: the
 * enabled MCP servers and custom connectors the workspace has registered.
 * Returned as a system-prompt block, or null when nothing is registered.
 */
export async function connectedSystemsContext(workspaceId: string): Promise<string | null> {
  const [servers, connectors] = await Promise.all([
    db.mcpServer.findMany({
      where: { workspaceId, enabled: true, status: 'connected' },
      select: { name: true, url: true, description: true },
    }),
    db.integration.findMany({
      where: { workspaceId, source: 'custom', enabled: true },
      select: { name: true, description: true, url: true, category: true },
    }),
  ])
  const lines: string[] = []
  for (const s of servers) {
    lines.push(`- MCP server "${s.name}"${s.description ? ` — ${s.description}` : ''} (${s.url})`)
  }
  for (const c of connectors) {
    lines.push(
      `- ${c.category} connector "${c.name}"${c.description ? ` — ${c.description}` : ''}${c.url ? ` (${c.url})` : ''}`
    )
  }
  if (lines.length === 0) return null
  return (
    'CONNECTED SYSTEMS (workspace registry — for awareness only, you cannot call them directly):\n' +
    lines.join('\n') +
    '\nMention these only when the user asks about connected systems or when directly relevant.'
  )
}
