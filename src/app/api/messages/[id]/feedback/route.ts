import { db } from '@/lib/db'
import { requireAuth } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'

interface Params { params: Promise<{ id: string }> }

/** Feedback on an assistant answer (helpful / unhelpful). */
export async function POST(req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const { feedback } = await readJSON<{ feedback?: string }>(req)
    if (!['helpful', 'unhelpful', null].includes(feedback ?? null)) {
      return fail('Feedback must be "helpful", "unhelpful", or null.')
    }
    const message = await db.message.findUnique({
      where: { id },
      include: { conversation: true },
    })
    if (!message) return fail('Message not found.', 404)
    if (message.conversation.userId !== auth.userId) {
      return fail('You do not have access to this message.', 403)
    }
    await db.message.update({
      where: { id },
      data: { feedback: feedback ?? null },
    })
    return ok({ ok: true })
  })
}
