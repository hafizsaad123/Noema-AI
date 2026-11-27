import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { startIngestion, logActivity } from '@/lib/noema/ingest'
import { serializeItem } from '@/lib/noema/serializers'

export async function GET(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const url = new URL(req.url)
    const workspaceId = url.searchParams.get('workspaceId') ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const q = url.searchParams.get('q')?.trim() ?? ''
    const type = url.searchParams.get('type') ?? ''
    const projectId = url.searchParams.get('projectId') ?? ''
    const status = url.searchParams.get('status') ?? ''
    const sort = url.searchParams.get('sort') ?? 'recent'
    const page = Math.max(1, parseInt(url.searchParams.get('page') ?? '1', 10) || 1)
    const pageSize = 24

    const where: Record<string, unknown> = {
      workspaceId,
      deletedAt: null,
      archivedAt: null,
    }
    if (q) {
      where.OR = [
        { title: { contains: q } },
        { summary: { contains: q } },
        { extractedText: { contains: q } },
        { content: { contains: q } },
      ]
    }
    if (type) where.contentType = type
    if (projectId === 'none') {
      where.projectId = null
    } else if (projectId) {
      where.projectId = projectId
    }
    if (status) where.status = status

    const orderBy =
      sort === 'title'
        ? { title: 'asc' as const }
        : sort === 'oldest'
          ? { createdAt: 'asc' as const }
          : { createdAt: 'desc' as const }

    const [items, total] = await Promise.all([
      db.knowledgeItem.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { project: { select: { id: true, name: true, color: true } } },
      }),
      db.knowledgeItem.count({ where }),
    ])

    return ok({
      items: items.map(serializeItem),
      total,
      page,
      pageCount: Math.ceil(total / pageSize),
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
      projectId?: string | null
      tags?: string[]
      visibility?: string
    }>(req)
    const workspaceId = body.workspaceId ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const title = (body.title ?? '').trim()
    const content = (body.content ?? '').trim()
    if (!title && !content) return fail('Add a title or some content.')
    if (body.visibility && !['private', 'workspace'].includes(body.visibility)) {
      return fail('Visibility must be "private" or "workspace".')
    }

    // Duplicate detection by content hash.
    const { hashContent } = await import('@/lib/noema/auth')
    const hash = content ? hashContent(content) : null
    if (hash) {
      const dup = await db.knowledgeItem.findFirst({
        where: { workspaceId, contentHash: hash, deletedAt: null },
      })
      if (dup) {
        return fail(`A similar item already exists: “${dup.title}”. Not creating a duplicate.`, 409, { duplicateOf: dup.id })
      }
    }

    const item = await db.knowledgeItem.create({
      data: {
        workspaceId,
        creatorId: auth.userId,
        title: title || content.slice(0, 80),
        contentType: 'note',
        sourceType: 'manual',
        content,
        projectId: body.projectId ?? null,
        tags: JSON.stringify(body.tags ?? []),
        visibility: body.visibility ?? 'workspace',
        status: 'pending',
        contentHash: hash,
      },
    })
    await logActivity(workspaceId, auth.userId, 'capture', 'knowledge', item.id, `Added note “${item.title}”`)
    startIngestion(item.id)
    return ok(serializeItem(item))
  })
}
