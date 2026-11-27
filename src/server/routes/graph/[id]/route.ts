// Dismiss a graph connection. AI/user edges are soft-dismissed so the same
// pair is never re-suggested later. Derived "part of" edges cannot be removed
// here — they reflect project membership.
import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok } from '@/lib/noema/api'

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await ctx.params
    const url = new URL(req.url)
    const workspaceId = url.searchParams.get('workspaceId') ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    if (id.startsWith('sys:')) {
      return fail('This connection reflects project membership. Move the item to another project to change it.', 400)
    }

    const edge = await db.graphEdge.findUnique({ where: { id } })
    if (!edge || edge.workspaceId !== workspaceId || edge.dismissedAt) {
      return fail('Connection not found.', 404)
    }

    await db.graphEdge.update({ where: { id }, data: { dismissedAt: new Date() } })
    return ok({ dismissed: true })
  })
}
