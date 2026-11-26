import { db } from '@/lib/db'
import { requireAuth } from '@/lib/noema/auth'
import { handle, ok, readJSON } from '@/lib/noema/api'

export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await readJSON<{ id?: string }>(req).catch(() => ({ id: null as string | null }))
    if (id) {
      const n = await db.notification.findUnique({ where: { id } })
      if (n && n.userId === auth.userId) {
        await db.notification.update({ where: { id }, data: { read: true } })
      }
    } else {
      await db.notification.updateMany({
        where: { userId: auth.userId, read: false },
        data: { read: true },
      })
    }
    return ok({ ok: true })
  })
}
