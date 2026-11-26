import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { startIngestion, logActivity } from '@/lib/noema/ingest'
import { safeJSON } from '@/lib/noema/retrieval'
import { serializeItem } from '@/lib/noema/serializers'

interface Params {
  params: Promise<{ id: string }>
}

async function loadAuthorized(id: string, userId: string) {
  const item = await db.knowledgeItem.findUnique({
    where: { id },
    include: { project: { select: { id: true, name: true, color: true } } },
  })
  if (!item || item.deletedAt) return { error: fail('Knowledge item not found.', 404) }
  const membership = await requireWorkspaceAccess(item.workspaceId, userId).catch(() => null)
  if (!membership) return { error: fail('You do not have access to this item.', 403) }
  // Private items are only visible to their creator (and workspace owners/admins).
  if (
    item.visibility === 'private' &&
    item.creatorId !== userId &&
    !['owner', 'admin'].includes(membership.role)
  ) {
    return { error: fail('This item is private.', 403) }
  }
  return { item, workspaceId: item.workspaceId }
}

export async function GET(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const result = await loadAuthorized(id, auth.userId)
    if ('error' in result) return result.error!
    const item = result.item!
    const chunks = await db.knowledgeChunk.findMany({
      where: { itemId: item.id },
      orderBy: { chunkIndex: 'asc' },
    })
    // Related knowledge: share a project or topic overlap (simple, honest signals).
    const topics = safeJSON<string[]>(item.topics) ?? []
    const related = await db.knowledgeItem.findMany({
      where: {
        workspaceId: item.workspaceId,
        id: { not: item.id },
        deletedAt: null,
        status: 'ready',
        OR: [
          ...(item.projectId ? [{ projectId: item.projectId }] : []),
          ...(topics.length
            ? topics.map((t) => ({ topics: { contains: t } as never }))
            : []),
        ],
      },
      take: 5,
      orderBy: { updatedAt: 'desc' },
      select: { id: true, title: true, contentType: true, summary: true },
    })
    // If ingestion flagged this item as a duplicate, include the original
    // (only when the original is still live — trashed originals are ignored).
    let duplicateOf: { id: string; title: string; contentType: string } | null = null
    if (item.duplicateOfId) {
      const original = await db.knowledgeItem.findUnique({
        where: { id: item.duplicateOfId },
        select: { id: true, title: true, contentType: true, deletedAt: true },
      })
      duplicateOf = original && !original.deletedAt ? original : null
    }
    return ok({
      ...serializeItem(item),
      content: item.content,
      extractedText: item.extractedText,
      entities: safeJSON<string[]>(item.entities) ?? [],
      fileSize: item.fileSize,
      mimeType: item.mimeType,
      chunkCount: chunks.length,
      related,
      duplicateOf,
      canEdit: true,
    })
  })
}

export async function PATCH(req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const result = await loadAuthorized(id, auth.userId)
    if ('error' in result) return result.error!
    const item = result.item!

    const body = await readJSON<{
      title?: string
      content?: string
      projectId?: string | null
      tags?: string[]
      visibility?: string
      summary?: string
    }>(req)

    const data: Record<string, unknown> = {}
    if (typeof body.title === 'string' && body.title.trim()) data.title = body.title.trim()
    if (typeof body.content === 'string') {
      data.content = body.content
      // Editing content re-triggers processing for notes.
      if (item.contentType === 'note') {
        data.status = 'pending'
        data.progress = 0
      }
    }
    if (body.projectId !== undefined) data.projectId = body.projectId
    if (body.tags !== undefined) data.tags = JSON.stringify(body.tags)
    if (body.visibility && ['private', 'workspace'].includes(body.visibility)) {
      data.visibility = body.visibility
    }
    if (typeof body.summary === 'string') data.summary = body.summary

    const updated = await db.knowledgeItem.update({
      where: { id: item.id },
      data,
      include: { project: { select: { id: true, name: true, color: true } } },
    })
    if (body.content !== undefined && item.contentType === 'note') {
      startIngestion(item.id)
    }
    await logActivity(item.workspaceId, auth.userId, 'edit', 'knowledge', item.id, `Edited “${updated.title}”`)
    return ok(serializeItem(updated))
  })
}

export async function DELETE(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const result = await loadAuthorized(id, auth.userId)
    if ('error' in result) return result.error!
    const item = result.item!
    await db.knowledgeItem.update({
      where: { id: item.id },
      data: { deletedAt: new Date() },
    })
    await logActivity(item.workspaceId, auth.userId, 'trash', 'knowledge', item.id, `Moved “${item.title}” to trash`)
    return ok({ ok: true })
  })
}
