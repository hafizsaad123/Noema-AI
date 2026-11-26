import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok } from '@/lib/noema/api'
import { parseAnswers } from '@/lib/noema/forms'

interface Params { params: Promise<{ id: string }> }

export async function GET(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const form = await db.form.findUnique({
      where: { id },
      select: { id: true, workspaceId: true, deletedAt: true },
    })
    if (!form || form.deletedAt) return fail('Form not found.', 404)
    await requireWorkspaceAccess(form.workspaceId, auth.userId)

    const responses = await db.formResponse.findMany({
      where: { formId: id },
      orderBy: { submittedAt: 'desc' },
      take: 500,
      select: { id: true, answers: true, submittedAt: true },
    })

    return ok({
      responses: responses.map((r) => ({
        id: r.id,
        answers: parseAnswers(r.answers),
        submittedAt: r.submittedAt,
      })),
    })
  })
}
