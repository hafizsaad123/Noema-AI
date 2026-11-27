// MCP connection check — probes the endpoint with a JSON-RPC initialize call.
// The operation itself always succeeds; the returned `status` field conveys
// whether the server is reachable.
import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok } from '@/lib/noema/api'
import { serializeMcpServer } from '@/lib/noema/serializers'
import { checkMcpEndpoint } from '@/lib/noema/mcp'

interface Params {
  params: Promise<{ id: string }>
}

export async function POST(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const server = await db.mcpServer.findUnique({ where: { id } })
    if (!server) return fail('MCP server not found.', 404)
    await requireWorkspaceAccess(server.workspaceId, auth.userId)

    const check = await checkMcpEndpoint(server.url)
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
