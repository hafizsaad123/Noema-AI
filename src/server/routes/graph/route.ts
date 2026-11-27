// Knowledge graph — read model + manual connection creation.
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, rateLimit, readJSON } from '@/lib/noema/api'
import { getGraphData, createManualEdge, nodeTitles } from '@/lib/noema/graph'
import { logActivity } from '@/lib/noema/ingest'

export async function GET(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const url = new URL(req.url)
    const workspaceId = url.searchParams.get('workspaceId') ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)
    const data = await getGraphData(workspaceId)
    return ok(data)
  })
}

export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    if (!rateLimit(`graph-connect:${auth.userId}`, 20, 60_000)) {
      return fail('Too many connections created at once. Please wait a moment.', 429)
    }
    const body = await readJSON<{
      workspaceId?: string
      fromId?: string
      toId?: string
      kind?: string
      reason?: string
    }>(req)

    const workspaceId = body.workspaceId ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const fromId = (body.fromId ?? '').trim()
    const toId = (body.toId ?? '').trim()
    if (!fromId || !toId) return fail('Pick two items to connect.')
    if (fromId === toId) return fail('An item cannot be connected to itself.')

    const result = await createManualEdge(
      workspaceId,
      fromId,
      toId,
      body.kind ?? 'related',
      (body.reason ?? '').trim().slice(0, 120) || null
    )
    if ('error' in result) return fail(result.error, 400)

    const titles = await nodeTitles(workspaceId, [fromId, toId])
    const a = titles.get(fromId)?.title ?? 'Item'
    const b = titles.get(toId)?.title ?? 'item'
    if (!result.existing) {
      await logActivity(workspaceId, auth.userId, 'edit', 'graph', result.edge.id, `Connected “${a}” and “${b}”`)
    }
    return ok({ edge: result.edge, existing: result.existing, from: { id: fromId, title: a }, to: { id: toId, title: b } })
  })
}
