import { db } from '@/lib/db'
import { handle, fail, ok, readJSON, rateLimit, clientKey } from '@/lib/noema/api'

export async function POST(req: Request) {
  return handle(async () => {
    if (!rateLimit(clientKey(req, 'contact'), 5, 10 * 60_000)) {
      return fail('Too many messages sent. Please try again later.', 429)
    }
    const body = await readJSON<{ name?: string; email?: string; company?: string; message?: string }>(req)
    const name = (body.name ?? '').trim()
    const email = (body.email ?? '').trim().toLowerCase()
    const message = (body.message ?? '').trim()
    if (!name) return fail('Enter your name.')
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail('Enter a valid email address.')
    if (message.length < 10) return fail('Write a message (at least 10 characters).')

    await db.contactMessage.create({
      data: { name, email, company: (body.company ?? '').trim() || null, message },
    })
    return ok({ ok: true })
  })
}
