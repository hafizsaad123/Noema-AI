import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { startIngestion } from '@/lib/noema/ingest'

/** Capture a web page by URL: creates an item and processes it asynchronously. */
export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const body = await readJSON<{ url?: string; projectId?: string | null; workspaceId?: string }>(req)
    const workspaceId = body.workspaceId ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const raw = (body.url ?? '').trim()
    if (!raw) return fail('Enter a URL.')
    let url: URL
    try {
      url = new URL(raw.startsWith('http') ? raw : `https://${raw}`)
    } catch {
      return fail('Enter a valid URL.')
    }
    if (!['http:', 'https:'].includes(url.protocol)) return fail('Only http(s) URLs are supported.')

    const item = await db.knowledgeItem.create({
      data: {
        workspaceId,
        creatorId: auth.userId,
        title: url.hostname + url.pathname.slice(0, 60),
        contentType: 'url',
        sourceType: 'url',
        originalUrl: url.toString(),
        projectId: body.projectId ?? null,
        status: 'pending',
      },
    })
    startIngestion(item.id)
    return ok({ id: item.id })
  })
}
