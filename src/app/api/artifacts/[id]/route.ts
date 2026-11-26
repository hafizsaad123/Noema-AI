// Artifact detail API — full fetch, partial updates (title/content/kind/
// description/pin) and soft delete. Mirrors the documents/[id] contract.
import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { isValidArtifactKind } from '@/lib/noema/artifacts'

interface Params {
  params: Promise<{ id: string }>
}

export async function GET(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const artifact = await db.artifact.findUnique({ where: { id } })
    if (!artifact || artifact.deletedAt) return fail('Artifact not found.', 404)
    await requireWorkspaceAccess(artifact.workspaceId, auth.userId)

    return ok({
      artifact: {
        id: artifact.id,
        title: artifact.title,
        kind: artifact.kind,
        description: artifact.description,
        content: artifact.content,
        pinned: artifact.pinned,
        updatedAt: artifact.updatedAt,
      },
    })
  })
}

export async function PATCH(req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const artifact = await db.artifact.findUnique({ where: { id } })
    if (!artifact || artifact.deletedAt) return fail('Artifact not found.', 404)
    await requireWorkspaceAccess(artifact.workspaceId, auth.userId)

    const body = await readJSON<{
      title?: string
      content?: string
      kind?: string
      description?: string
      pinned?: boolean
    }>(req)

    if (body.kind !== undefined && !isValidArtifactKind(body.kind)) {
      return fail('Invalid artifact kind. Use markdown, html, react, mermaid or code.')
    }

    const data: Record<string, unknown> = {}
    if (body.title?.trim()) data.title = body.title.trim().slice(0, 300)
    if (body.content !== undefined) data.content = body.content
    if (body.kind) data.kind = body.kind.toLowerCase()
    if (body.description !== undefined) {
      data.description = body.description.trim().slice(0, 500) || null
    }
    if (typeof body.pinned === 'boolean') data.pinned = body.pinned

    await db.artifact.update({ where: { id }, data })
    return ok({ ok: true })
  })
}

export async function DELETE(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const artifact = await db.artifact.findUnique({ where: { id } })
    if (!artifact || artifact.deletedAt) return fail('Artifact not found.', 404)
    await requireWorkspaceAccess(artifact.workspaceId, auth.userId)

    // Soft delete — the artifact drops out of every list but stays recoverable.
    await db.artifact.update({ where: { id }, data: { deletedAt: new Date() } })
    return ok({ ok: true })
  })
}
