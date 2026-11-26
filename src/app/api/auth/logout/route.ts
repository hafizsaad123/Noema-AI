import { destroySession } from '@/lib/noema/auth'
import { handle, ok } from '@/lib/noema/api'

export async function POST() {
  return handle(async () => {
    await destroySession()
    return ok({ ok: true })
  })
}
