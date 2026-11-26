import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { logActivity } from '@/lib/noema/ingest'
import {
  isFormStatus,
  normalizeQuestions,
  parseQuestions,
  MAX_FORM_DESCRIPTION,
  MAX_FORM_TITLE,
} from '@/lib/noema/forms'

interface Params { params: Promise<{ id: string }> }

export async function GET(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const form = await db.form.findUnique({
      where: { id },
      include: { _count: { select: { responses: true } } },
    })
    if (!form || form.deletedAt) return fail('Form not found.', 404)
    await requireWorkspaceAccess(form.workspaceId, auth.userId)

    return ok({
      form: {
        id: form.id,
        slug: form.slug,
        title: form.title,
        description: form.description,
        status: form.status,
        questions: parseQuestions(form.questions),
        responseCount: form._count.responses,
        updatedAt: form.updatedAt,
      },
    })
  })
}

export async function PATCH(req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const form = await db.form.findUnique({ where: { id }, select: { id: true, workspaceId: true, deletedAt: true } })
    if (!form || form.deletedAt) return fail('Form not found.', 404)
    await requireWorkspaceAccess(form.workspaceId, auth.userId)

    const body = await readJSON<{
      title?: string
      description?: string
      status?: string
      questions?: unknown
    }>(req)

    const data: Record<string, unknown> = {}

    if (body.title !== undefined) {
      const title = body.title.trim()
      if (!title) return fail('Form title cannot be empty.')
      if (title.length > MAX_FORM_TITLE) {
        return fail(`Form title is too long (max ${MAX_FORM_TITLE} characters).`)
      }
      data.title = title
    }
    if (body.description !== undefined) {
      const description = body.description.trim()
      if (description.length > MAX_FORM_DESCRIPTION) {
        return fail('Form description is too long.')
      }
      data.description = description
    }
    if (body.status !== undefined) {
      if (!isFormStatus(body.status)) return fail('Invalid form status.')
      data.status = body.status
    }
    if (body.questions !== undefined) {
      const questions = normalizeQuestions(body.questions)
      if (!questions) return fail('Invalid questions payload.')
      data.questions = JSON.stringify(questions)
    }

    if (Object.keys(data).length === 0) return ok({ ok: true })
    await db.form.update({ where: { id }, data })
    return ok({ ok: true })
  })
}

export async function DELETE(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const form = await db.form.findUnique({
      where: { id },
      select: { id: true, workspaceId: true, title: true, deletedAt: true },
    })
    if (!form || form.deletedAt) return fail('Form not found.', 404)
    await requireWorkspaceAccess(form.workspaceId, auth.userId)

    await db.form.update({ where: { id }, data: { deletedAt: new Date() } })
    await logActivity(form.workspaceId, auth.userId, 'document', 'form', form.id, `Deleted form “${form.title}”`)
    return ok({ ok: true })
  })
}
