// Public form submission endpoint — no authentication, rate limited per
// client. Validates required questions and value shapes before persisting.
import { db } from '@/lib/db'
import { handle, fail, ok, readJSON, rateLimit, clientKey } from '@/lib/noema/api'
import { logActivity } from '@/lib/noema/ingest'
import { parseQuestions, validateSubmission } from '@/lib/noema/forms'

interface Params { params: Promise<{ slug: string }> }

export async function POST(req: Request, { params }: Params) {
  return handle(async () => {
    if (!rateLimit(clientKey(req, 'form-submit'), 10, 60_000)) {
      return fail('Too many submissions. Please wait a moment and try again.', 429)
    }

    const { slug } = await params
    const form = await db.form.findUnique({
      where: { slug },
      select: {
        id: true,
        workspaceId: true,
        title: true,
        status: true,
        questions: true,
        deletedAt: true,
      },
    })
    if (!form || form.deletedAt) return fail('Form not found.', 404)
    if (form.status !== 'open') return fail('This form is closed.', 403)

    const body = await readJSON<{ answers?: unknown }>(req)
    const result = validateSubmission(parseQuestions(form.questions), body.answers)
    if (!result.valid) return fail(result.message, 422)

    await db.formResponse.create({
      data: { formId: form.id, answers: JSON.stringify(result.answers) },
    })

    await logActivity(
      form.workspaceId,
      null,
      'system',
      'form',
      form.id,
      `New response on “${form.title}”`
    )
    return ok({ ok: true })
  })
}
