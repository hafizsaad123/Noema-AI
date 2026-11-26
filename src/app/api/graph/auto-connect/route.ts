// AI auto-connect — Noema AI scans the workspace graph and creates the most
// valuable missing connections. With focusId, it connects one freshly created
// item against the rest of the workspace instead.
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, rateLimit, readJSON } from '@/lib/noema/api'
import { suggestConnections } from '@/lib/noema/graph'
import { logActivity } from '@/lib/noema/ingest'

export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    if (!rateLimit(`auto-connect:${auth.userId}`, 5, 60_000)) {
      return fail('The connection engine is cooling down. Try again in a minute.', 429)
    }

    const body = await readJSON<{ workspaceId?: string; focusId?: string; scope?: 'all' | 'orphans' }>(req)
    const workspaceId = body.workspaceId ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const result = await suggestConnections(workspaceId, {
      focusId: body.focusId?.trim() || undefined,
    })

    if (result.created.length > 0) {
      await logActivity(
        workspaceId,
        null,
        'agent',
        'graph',
        result.created[0].id,
        `Noema AI made ${result.created.length} new connection${result.created.length === 1 ? '' : 's'} in the knowledge graph`
      )
    }

    return ok({
      created: result.created,
      considered: result.considered,
      skipped: result.skipped ?? null,
    })
  })
}
