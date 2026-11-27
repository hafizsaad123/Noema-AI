// Whiteboard detail API — read, patch (title / scene data), soft delete.
import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'

interface Params {
  params: Promise<{ id: string }>
}

export async function GET(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const board = await db.whiteboard.findUnique({ where: { id } })
    if (!board || board.deletedAt) return fail('Whiteboard not found.', 404)
    await requireWorkspaceAccess(board.workspaceId, auth.userId)
    return ok({
      whiteboard: {
        id: board.id,
        title: board.title,
        data: board.data,
        updatedAt: board.updatedAt,
      },
    })
  })
}

export async function PATCH(req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const board = await db.whiteboard.findUnique({ where: { id } })
    if (!board || board.deletedAt) return fail('Whiteboard not found.', 404)
    await requireWorkspaceAccess(board.workspaceId, auth.userId)

    const body = await readJSON<{ title?: string; data?: string }>(req)
    const data: Record<string, unknown> = {}

    if (body.title !== undefined) {
      const title = body.title.trim().slice(0, 120)
      if (!title) return fail('Whiteboard title is required.')
      data.title = title
    }

    if (body.data !== undefined) {
      // Tolerant validation: an object with an `objects` array, or a raw array.
      let parsed: unknown
      try {
        parsed = JSON.parse(body.data)
      } catch {
        return fail('Invalid whiteboard data.')
      }
      let scene: { objects: unknown[] }
      if (Array.isArray(parsed)) {
        scene = { objects: parsed }
      } else if (
        parsed !== null &&
        typeof parsed === 'object' &&
        Array.isArray((parsed as { objects?: unknown }).objects)
      ) {
        scene = parsed as { objects: unknown[] }
      } else {
        return fail('Invalid whiteboard data.')
      }
      data.data = JSON.stringify(scene)
    }

    if (!Object.keys(data).length) return fail('Nothing to update.')

    const updated = await db.whiteboard.update({ where: { id }, data })
    return ok({ ok: true, updatedAt: updated.updatedAt })
  })
}

export async function DELETE(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const board = await db.whiteboard.findUnique({ where: { id } })
    if (!board) return fail('Whiteboard not found.', 404)
    await requireWorkspaceAccess(board.workspaceId, auth.userId)
    await db.whiteboard.update({ where: { id }, data: { deletedAt: new Date() } })
    return ok({ ok: true })
  })
}
