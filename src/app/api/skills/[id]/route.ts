// Skill detail — update or remove a skill preset (builtin skills are editable
// too; they are workspace-owned starter presets, not global definitions).
import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { serializeSkill } from '@/lib/noema/serializers'
import { slugify, uniqueSkillSlug } from '@/lib/noema/skills'

interface Params {
  params: Promise<{ id: string }>
}

async function loadAuthorized(id: string, userId: string) {
  const skill = await db.skill.findUnique({ where: { id } })
  if (!skill) return { error: fail('Skill not found.', 404) }
  const membership = await requireWorkspaceAccess(skill.workspaceId, userId).catch(() => null)
  if (!membership) return { error: fail('You do not have access to this skill.', 403) }
  return { skill }
}

export async function PATCH(req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const result = await loadAuthorized(id, auth.userId)
    if ('error' in result) return result.error!
    const skill = result.skill!

    const body = await readJSON<{
      name?: string
      description?: string
      instructions?: string
      icon?: string
      color?: string
      enabled?: boolean
    }>(req)

    const data: Record<string, unknown> = {}
    if (body.name !== undefined) {
      const name = body.name.trim()
      if (!name || name.length > 60) return fail('Skill name must be 1–60 characters.')
      data.name = name
      if (name !== skill.name) {
        data.slug = await uniqueSkillSlug(skill.workspaceId, slugify(name), skill.id)
      }
    }
    if (body.description !== undefined) {
      const description = body.description.trim()
      if (description.length > 200) return fail('Description must be at most 200 characters.')
      data.description = description
    }
    if (body.instructions !== undefined) {
      const instructions = body.instructions.trim()
      if (!instructions || instructions.length > 4000) {
        return fail('Instructions must be 1–4000 characters.')
      }
      data.instructions = instructions
    }
    if (typeof body.icon === 'string' && body.icon.trim()) data.icon = body.icon.trim()
    if (typeof body.color === 'string' && body.color.trim()) data.color = body.color.trim()
    if (typeof body.enabled === 'boolean') data.enabled = body.enabled

    const updated = await db.skill.update({ where: { id: skill.id }, data })
    return ok(serializeSkill(updated))
  })
}

export async function DELETE(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const result = await loadAuthorized(id, auth.userId)
    if ('error' in result) return result.error!
    await db.skill.delete({ where: { id: result.skill!.id } })
    return ok({ ok: true })
  })
}
