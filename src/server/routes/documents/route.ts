import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { logActivity } from '@/lib/noema/ingest'

export async function GET(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const url = new URL(req.url)
    const workspaceId = url.searchParams.get('workspaceId') ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const documents = await db.document.findMany({
      where: { workspaceId, deletedAt: null },
      orderBy: { updatedAt: 'desc' },
      take: 100,
      include: { project: { select: { id: true, name: true, color: true } } },
    })
    return ok({
      documents: documents.map((d) => ({
        id: d.id,
        title: d.title,
        docType: d.docType,
        source: d.source,
        version: d.version,
        projectId: d.projectId,
        project: d.project,
        updatedAt: d.updatedAt,
        createdAt: d.createdAt,
      })),
    })
  })
}

export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const body = await readJSON<{
      workspaceId?: string
      title?: string
      content?: string
      docType?: string
      projectId?: string | null
    }>(req)
    const workspaceId = body.workspaceId ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const title = (body.title ?? '').trim()
    if (!title) return fail('Document title is required.')
    if (!body.content?.trim()) return fail('Document content is required.')
    if (body.docType && !['brief', 'report', 'summary', 'plan', 'other'].includes(body.docType)) {
      return fail('Invalid document type.')
    }

    const doc = await db.document.create({
      data: {
        workspaceId,
        authorId: auth.userId,
        title,
        content: body.content,
        docType: body.docType ?? 'other',
        projectId: body.projectId ?? null,
      },
    })
    await logActivity(workspaceId, auth.userId, 'document', 'document', doc.id, `Created document “${title}”`)
    return ok({ id: doc.id })
  })
}
