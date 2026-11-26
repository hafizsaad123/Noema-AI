import { db } from '@/lib/db'
import { requireAuth } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { normalizeAccessMode } from '@/lib/noema/agent-actions'

export async function PATCH(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const body = await readJSON<Record<string, unknown>>(req)
    const data: Record<string, unknown> = {}
    const bools = ['aiMemoryEnabled', 'notifyProcessing', 'notifyAgents', 'notifyTeam', 'saveSearchHistory']
    for (const key of bools) {
      if (typeof body[key] === 'boolean') data[key] = body[key]
    }
    if (typeof body.theme === 'string' && ['system', 'light', 'dark'].includes(body.theme)) {
      data.theme = body.theme
    }
    if (typeof body.aiAccessMode === 'string') {
      data.aiAccessMode = normalizeAccessMode(body.aiAccessMode)
    }
    if (!Object.keys(data).length) return fail('No valid preference fields provided.')

    await db.userPreference.upsert({
      where: { userId: auth.userId },
      create: { userId: auth.userId, ...data },
      update: data,
    })
    return ok({ ok: true })
  })
}
