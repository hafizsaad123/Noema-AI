import { db } from '@/lib/db'
import { requireAuth } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'

export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const body = await readJSON<{ useCase?: string; completed?: boolean; skipped?: boolean }>(req)
    if (body.useCase && body.useCase.length > 60) return fail('Invalid use case.')
    await db.user.update({
      where: { id: auth.userId },
      data: {
        useCase: body.useCase ?? undefined,
        onboarded: body.completed === true || body.skipped === true ? true : undefined,
      },
    })
    return ok({ ok: true })
  })
}
