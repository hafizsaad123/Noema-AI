import { db } from '@/lib/db'
import { requireAuth, hashPassword, verifyPassword } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'

export async function PATCH(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const body = await readJSON<{ name?: string; currentPassword?: string; newPassword?: string }>(req)
    const data: Record<string, unknown> = {}

    if (body.name !== undefined) {
      const name = body.name.trim()
      if (!name) return fail('Name cannot be empty.')
      data.name = name
    }

    if (body.newPassword) {
      if (body.newPassword.length < 8) return fail('New password must be at least 8 characters.')
      const user = await db.user.findUnique({ where: { id: auth.userId } })
      if (!user) return fail('Account not found.', 404)
      if (!body.currentPassword) return fail('Enter your current password to change it.')
      if (!verifyPassword(body.currentPassword, user.passwordHash)) {
        return fail('Your current password is incorrect.', 403)
      }
      data.passwordHash = hashPassword(body.newPassword)
    }

    await db.user.update({ where: { id: auth.userId }, data })
    return ok({ ok: true })
  })
}
