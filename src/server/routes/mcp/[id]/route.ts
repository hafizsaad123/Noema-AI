// MCP server detail — update settings or remove a registered endpoint.
// Changing the URL re-runs the reachability probe before the new value
// can be trusted.
import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { serializeMcpServer } from '@/lib/noema/serializers'
import { checkMcpEndpoint, isHttpUrl } from '@/lib/noema/mcp'

interface Params {
  params: Promise<{ id: string }>
}

async function loadAuthorized(id: string, userId: string) {
  const server = await db.mcpServer.findUnique({ where: { id } })
  if (!server) return { error: fail('MCP server not found.', 404) }
  const membership = await requireWorkspaceAccess(server.workspaceId, userId).catch(() => null)
  if (!membership) return { error: fail('You do not have access to this server.', 403) }
  return { server }
}

export async function PATCH(req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const result = await loadAuthorized(id, auth.userId)
    if ('error' in result) return result.error!
    const server = result.server!

    const body = await readJSON<{
      name?: string
      url?: string
      description?: string
      enabled?: boolean
    }>(req)

    const data: Record<string, unknown> = {}
    if (body.name !== undefined) {
      const name = body.name.trim()
      if (!name || name.length > 60) return fail('Server name must be 1–60 characters.')
      data.name = name
    }
    let urlChanged = false
    if (body.url !== undefined) {
      const url = body.url.trim()
      if (!isHttpUrl(url)) return fail('Server URL must be a valid http:// or https:// address.')
      if (url !== server.url) {
        data.url = url
        urlChanged = true
      }
    }
    if (body.description !== undefined) {
      data.description = body.description.trim().slice(0, 500)
    }
    if (typeof body.enabled === 'boolean') data.enabled = body.enabled

    // A changed endpoint must be re-verified before it can be trusted.
    if (urlChanged) {
      const check = await checkMcpEndpoint(data.url as string)
      data.status = check.status
      data.lastError = check.error
      data.lastCheckedAt = new Date()
    }

    const updated = await db.mcpServer.update({ where: { id: server.id }, data })
    return ok(serializeMcpServer(updated))
  })
}

export async function DELETE(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const result = await loadAuthorized(id, auth.userId)
    if ('error' in result) return result.error!
    await db.mcpServer.delete({ where: { id: result.server!.id } })
    return ok({ ok: true })
  })
}
