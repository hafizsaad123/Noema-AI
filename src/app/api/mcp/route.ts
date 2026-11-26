// MCP servers — external tool endpoints registered per workspace.
// Registration runs a reachability probe (JSON-RPC initialize handshake)
// immediately so the UI can show a truthful connection status.
import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { serializeMcpServer } from '@/lib/noema/serializers'
import { checkMcpEndpoint, isHttpUrl } from '@/lib/noema/mcp'

export async function GET(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const url = new URL(req.url)
    const workspaceId = url.searchParams.get('workspaceId') ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const servers = await db.mcpServer.findMany({
      where: { workspaceId },
      orderBy: { createdAt: 'desc' },
    })
    return ok({ servers: servers.map(serializeMcpServer) })
  })
}

export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const body = await readJSON<{
      workspaceId?: string
      name?: string
      url?: string
      description?: string
    }>(req)
    const workspaceId = body.workspaceId ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const name = (body.name ?? '').trim()
    if (!name || name.length > 60) return fail('Server name must be 1–60 characters.')
    const url = (body.url ?? '').trim()
    if (!isHttpUrl(url)) return fail('Server URL must be a valid http:// or https:// address.')

    const server = await db.mcpServer.create({
      data: {
        workspaceId,
        userId: auth.userId,
        name,
        url,
        description: (body.description ?? '').trim().slice(0, 500),
      },
    })

    // Probe the endpoint right away — a failed probe is still a successful
    // registration; the status field carries the reachability result.
    const check = await checkMcpEndpoint(url)
    const updated = await db.mcpServer.update({
      where: { id: server.id },
      data: {
        status: check.status,
        lastError: check.error,
        lastCheckedAt: new Date(),
      },
    })
    return ok(serializeMcpServer(updated))
  })
}
