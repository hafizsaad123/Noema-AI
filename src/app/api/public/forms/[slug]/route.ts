// Public form read endpoint — no authentication. Serves only what a
// submitter needs to answer the form; workspace and author metadata never
// leave the server.
import { db } from '@/lib/db'
import { handle, fail, ok } from '@/lib/noema/api'
import { parseQuestions } from '@/lib/noema/forms'

interface Params { params: Promise<{ slug: string }> }

export async function GET(_req: Request, { params }: Params) {
  return handle(async () => {
    const { slug } = await params
    const form = await db.form.findUnique({
      where: { slug },
      select: {
        id: true,
        title: true,
        description: true,
        status: true,
        questions: true,
        deletedAt: true,
      },
    })
    if (!form || form.deletedAt) return fail('Form not found.', 404)

    return ok({
      form: {
        title: form.title,
        description: form.description,
        status: form.status,
        questions: parseQuestions(form.questions),
      },
    })
  })
}
