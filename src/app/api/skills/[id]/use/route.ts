// Skill usage tracking — increments the usage counter. Called by the Ask
// flow (and available to the UI) whenever a skill powers an answer.
import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok } from '@/lib/noema/api'

interface Params {
  params: Promise<{ id: string }>
}

export async function POST(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const skill = await db.skill.findUnique({ where: { id } })
    if (!skill) return fail('Skill not found.', 404)
    await requireWorkspaceAccess(skill.workspaceId, auth.userId)

    const updated = await db.skill.update({
      where: { id: skill.id },
      data: { usageCount: { increment: 1 } },
    })
    return ok({ usageCount: updated.usageCount })
  })
}
