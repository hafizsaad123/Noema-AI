import { db } from '@/lib/db'
import { requireAuth } from '@/lib/noema/auth'
import { handle, ok } from '@/lib/noema/api'

export async function GET() {
  return handle(async () => {
    const auth = await requireAuth()
    const notifications = await db.notification.findMany({
      where: { userId: auth.userId },
      orderBy: { createdAt: 'desc' },
      take: 30,
    })
    return ok({
      notifications,
      unread: notifications.filter((n) => !n.read).length,
    })
  })
}
