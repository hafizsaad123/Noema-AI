// Inbox — the unified intake view for incoming and newly processed
// information (spec §08): new captures, processing progress, failed jobs
// with retry, and items needing review (unclassified content and
// duplicates detected during ingestion).
import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, ok } from '@/lib/noema/api'

export async function GET(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const url = new URL(req.url)
    const workspaceId = url.searchParams.get('workspaceId') ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const live = { workspaceId, deletedAt: null, archivedAt: null }

    const [processing, failed, recent, unclassified, duplicates] = await Promise.all([
      // In-flight ingestion.
      db.knowledgeItem.findMany({
        where: { ...live, status: { in: ['pending', 'processing'] } },
        orderBy: { createdAt: 'desc' },
        take: 25,
        select: { id: true, title: true, contentType: true, status: true, progress: true, createdAt: true },
      }),
      // Failed jobs — retryable.
      db.knowledgeItem.findMany({
        where: { ...live, status: 'failed' },
        orderBy: { updatedAt: 'desc' },
        take: 25,
        select: { id: true, title: true, contentType: true, processingError: true, updatedAt: true },
      }),
      // Newly captured (last 24h, ready) — the "New" shelf.
      db.knowledgeItem.findMany({
        where: {
          ...live,
          status: 'ready',
          createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        },
        orderBy: { createdAt: 'desc' },
        take: 25,
        select: {
          id: true,
          title: true,
          contentType: true,
          sourceType: true,
          summary: true,
          createdAt: true,
          project: { select: { id: true, name: true, color: true } },
        },
      }),
      // Ready but unclassified — no project and no user tags (never set or
      // explicitly empty).
      db.knowledgeItem.findMany({
        where: { ...live, status: 'ready', projectId: null, OR: [{ tags: null }, { tags: '[]' }] },
        orderBy: { createdAt: 'desc' },
        take: 25,
        select: {
          id: true,
          title: true,
          contentType: true,
          summary: true,
          createdAt: true,
          project: { select: { id: true, name: true, color: true } },
        },
      }),
      // Duplicates flagged by ingestion.
      db.knowledgeItem.findMany({
        where: { ...live, status: 'ready', duplicateOfId: { not: null } },
        orderBy: { updatedAt: 'desc' },
        take: 25,
        select: {
          id: true,
          title: true,
          contentType: true,
          updatedAt: true,
          duplicateOfId: true,
        },
      }),
    ])

    // Resolve the original for each duplicate (one small query, max 25).
    const duplicateIds = [...new Set(duplicates.map((d) => d.duplicateOfId!).filter(Boolean))]
    const originals = duplicateIds.length
      ? await db.knowledgeItem.findMany({
          where: { id: { in: duplicateIds } },
          select: { id: true, title: true, deletedAt: true },
        })
      : []
    const originalById = new Map(originals.map((o) => [o.id, o]))

    return ok({
      processing,
      failed,
      recent,
      unclassified,
      duplicates: duplicates
        .map((d) => {
          const original = d.duplicateOfId ? originalById.get(d.duplicateOfId) : undefined
          return {
            ...d,
            original: original && !original.deletedAt ? original : null,
          }
        })
        .filter((d) => d.original),
      counts: {
        processing: processing.length,
        failed: failed.length,
        review: unclassified.length + duplicates.length,
      },
    })
  })
}
