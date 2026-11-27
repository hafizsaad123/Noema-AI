// Integration detail — connect/disconnect and edit custom connectors.
// Builtin rows only accept `enabled` flips (and only when not alwaysOn);
// everything else about them is defined by the deployment, not the user.
import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { serializeIntegration } from '@/lib/noema/serializers'
import { builtinFor, connectorSlug, uniqueConnectorKey } from '@/lib/noema/integrations'

interface Params {
  params: Promise<{ id: string }>
}

async function loadAuthorized(id: string, userId: string) {
  const row = await db.integration.findUnique({ where: { id } })
  if (!row) return { error: fail('Connector not found.', 404) }
  const membership = await requireWorkspaceAccess(row.workspaceId, userId).catch(() => null)
  if (!membership) return { error: fail('You do not have access to this connector.', 403) }
  return { row }
}

export async function PATCH(req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const result = await loadAuthorized(id, auth.userId)
    if ('error' in result) return result.error!
    const row = result.row!

    const body = await readJSON<{
      enabled?: boolean
      name?: string
      description?: string
      category?: string
      url?: string | null
    }>(req)

    const data: Record<string, unknown> = {}

    if (typeof body.enabled === 'boolean') {
      if (row.source === 'builtin' && builtinFor(row.key)?.alwaysOn && body.enabled !== row.enabled) {
        return fail('This connector is part of the core system and is always on.')
      }
      data.enabled = body.enabled
      data.status = body.enabled ? 'connected' : 'disconnected'
    }

    if (row.source === 'custom') {
      if (body.name !== undefined) {
        const name = body.name.trim()
        if (!name || name.length > 60) return fail('Connector name must be 1–60 characters.')
        data.name = name
        if (name !== row.name) {
          data.key = await uniqueConnectorKey(row.workspaceId, connectorSlug(name), row.id)
        }
      }
      if (body.description !== undefined) {
        const description = body.description.trim()
        if (description.length > 200) return fail('Description must be at most 200 characters.')
        data.description = description
      }
      if (body.url !== undefined) {
        const url = (body.url ?? '').trim()
        if (url) {
          try {
            const parsed = new URL(url)
            if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('bad')
          } catch {
            return fail('URL must be a valid http(s) link.')
          }
        }
        data.url = url || null
      }
    }

    if (Object.keys(data).length === 0) return fail('Nothing to update.')

    const updated = await db.integration.update({ where: { id: row.id }, data })
    return ok(serializeIntegration(updated))
  })
}

export async function DELETE(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const result = await loadAuthorized(id, auth.userId)
    if ('error' in result) return result.error!
    const row = result.row!
    if (row.source === 'builtin') {
      return fail('Built-in connectors are part of the system and can be switched off, not deleted.')
    }
    await db.integration.delete({ where: { id: row.id } })
    return ok({ ok: true })
  })
}
