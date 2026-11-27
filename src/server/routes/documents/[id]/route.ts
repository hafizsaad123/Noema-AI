import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'

interface Params { params: Promise<{ id: string }> }

export async function GET(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const doc = await db.document.findUnique({
      where: { id },
      include: { project: { select: { id: true, name: true, color: true } } },
    })
    if (!doc || doc.deletedAt) return fail('Document not found.', 404)
    await requireWorkspaceAccess(doc.workspaceId, auth.userId)
    return ok({
      document: {
        id: doc.id,
        title: doc.title,
        content: doc.content,
        docType: doc.docType,
        source: doc.source,
        version: doc.version,
        projectId: doc.projectId,
        project: doc.project,
        createdAt: doc.createdAt,
        updatedAt: doc.updatedAt,
      },
    })
  })
}

export async function PATCH(req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const doc = await db.document.findUnique({ where: { id } })
    if (!doc || doc.deletedAt) return fail('Document not found.', 404)
    await requireWorkspaceAccess(doc.workspaceId, auth.userId)

    const body = await readJSON<{ title?: string; content?: string; docType?: string; projectId?: string | null }>(req)
    const data: Record<string, unknown> = {}
    if (body.title?.trim()) data.title = body.title.trim()
    if (body.content !== undefined) {
      data.content = body.content
      data.version = { increment: 1 }
    }
    if (body.docType && ['brief', 'report', 'summary', 'plan', 'other'].includes(body.docType)) data.docType = body.docType
    if (body.projectId !== undefined) data.projectId = body.projectId

    await db.document.update({ where: { id }, data })
    return ok({ ok: true })
  })
}

export async function DELETE(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const doc = await db.document.findUnique({ where: { id } })
    if (!doc) return fail('Document not found.', 404)
    await requireWorkspaceAccess(doc.workspaceId, auth.userId)
    await db.document.delete({ where: { id } })
    return ok({ ok: true })
  })
}
