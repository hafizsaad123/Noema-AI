import { randomBytes } from 'crypto'
import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { logActivity } from '@/lib/noema/ingest'
import { MAX_FORM_DESCRIPTION, MAX_FORM_TITLE } from '@/lib/noema/forms'

export async function GET(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const url = new URL(req.url)
    const workspaceId = url.searchParams.get('workspaceId') ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const forms = await db.form.findMany({
      where: { workspaceId, deletedAt: null },
      orderBy: { updatedAt: 'desc' },
      take: 200,
      include: { _count: { select: { responses: true } } },
    })

    return ok({
      forms: forms.map((f) => ({
        id: f.id,
        slug: f.slug,
        title: f.title,
        description: f.description,
        status: f.status,
        responseCount: f._count.responses,
        updatedAt: f.updatedAt,
        createdAt: f.createdAt,
      })),
    })
  })
}

export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const body = await readJSON<{ workspaceId?: string; title?: string; description?: string }>(req)
    const workspaceId = body.workspaceId ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const title = (body.title ?? '').trim() || 'Untitled form'
    if (title.length > MAX_FORM_TITLE) {
      return fail(`Form title is too long (max ${MAX_FORM_TITLE} characters).`)
    }
    const description = (body.description ?? '').trim().slice(0, MAX_FORM_DESCRIPTION)

    // 10-char hex slug; retry up to 3x on the (very unlikely) collision.
    let slug = ''
    for (let attempt = 0; attempt < 3; attempt++) {
      const candidate = randomBytes(5).toString('hex')
      const existing = await db.form.findUnique({
        where: { slug: candidate },
        select: { id: true },
      })
      if (!existing) {
        slug = candidate
        break
      }
    }
    if (!slug) return fail('Could not allocate a form link. Please try again.', 503)

    // One starter short-text question so the builder opens with something alive.
    const questions = JSON.stringify([
      {
        id: randomBytes(8).toString('hex'),
        type: 'short',
        title: 'Your name',
        required: false,
        options: [],
      },
    ])

    const form = await db.form.create({
      data: { workspaceId, authorId: auth.userId, slug, title, description, questions },
      select: { id: true, slug: true },
    })

    await logActivity(workspaceId, auth.userId, 'document', 'form', form.id, `Created form “${title}”`)
    return ok({ id: form.id, slug: form.slug })
  })
}
