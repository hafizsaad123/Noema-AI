// Integrations — workspace services & connectors.
//
// Listing auto-seeds the builtin rows (web-research, url-capture) the first
// time a workspace opens this page; users can additionally register custom
// connectors, which are surfaced to Noema AI as awareness context.
import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON, rateLimit } from '@/lib/noema/api'
import { serializeIntegration } from '@/lib/noema/serializers'
import {
  BUILTIN_CONNECTORS,
  CONNECTOR_CATEGORIES,
  seedWorkspaceIntegrations,
  connectorSlug,
  uniqueConnectorKey,
} from '@/lib/noema/integrations'

export async function GET(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const url = new URL(req.url)
    const workspaceId = url.searchParams.get('workspaceId') ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    await seedWorkspaceIntegrations(workspaceId, auth.userId)

    const rows = await db.integration.findMany({ where: { workspaceId } })
    // Builtin rows first in catalog order, then custom by creation.
    const order = new Map(BUILTIN_CONNECTORS.map((c, i) => [c.key, i]))
    const integrations = rows
      .map(serializeIntegration)
      .sort((a, b) => {
        if (a.source !== b.source) return a.source === 'builtin' ? -1 : 1
        if (a.source === 'builtin') return (order.get(a.key) ?? 99) - (order.get(b.key) ?? 99)
        return a.createdAt.getTime() - b.createdAt.getTime()
      })
    return ok({ integrations })
  })
}

export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    if (!rateLimit(`integration-create:${auth.userId}`, 10, 60_000)) {
      return fail('You are adding connectors very quickly. Please wait a moment.', 429)
    }

    const body = await readJSON<{
      workspaceId?: string
      name?: string
      description?: string
      category?: string
      url?: string
    }>(req)
    const workspaceId = body.workspaceId ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const name = (body.name ?? '').trim()
    if (!name || name.length > 60) return fail('Connector name must be 1–60 characters.')
    const description = (body.description ?? '').trim()
    if (description.length > 200) return fail('Description must be at most 200 characters.')
    const category = (body.category ?? '').trim() || 'Other'
    if (category.length > 40) return fail('Category must be at most 40 characters.')
    if (!(CONNECTOR_CATEGORIES as readonly string[]).includes(category)) {
      return fail('Category is not one of the known connector categories.')
    }
    const url = (body.url ?? '').trim()
    if (url) {
      try {
        const parsed = new URL(url)
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('bad')
      } catch {
        return fail('URL must be a valid http(s) link.')
      }
    }

    const key = await uniqueConnectorKey(workspaceId, connectorSlug(name))
    const row = await db.integration.create({
      data: {
        workspaceId,
        userId: auth.userId,
        key,
        name,
        description,
        category,
        source: 'custom',
        url: url || null,
        status: 'connected',
        enabled: true,
      },
    })
    return ok(serializeIntegration(row))
  })
}
