// Skills — reusable instruction presets that tune Noema AI's behavior.
// Listing a workspace with zero skills auto-seeds starter presets so the
// page is useful immediately; creation validates and slugifies names.
import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON, rateLimit } from '@/lib/noema/api'
import { serializeSkill } from '@/lib/noema/serializers'
import { STARTER_SKILLS, slugify, uniqueSkillSlug } from '@/lib/noema/skills'

export async function GET(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const url = new URL(req.url)
    const workspaceId = url.searchParams.get('workspaceId') ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    // First listing seeds the starter skills (idempotent — a concurrent
    // request may be seeding the same slugs at the same time).
    const count = await db.skill.count({ where: { workspaceId } })
    if (count === 0) {
      for (const s of STARTER_SKILLS) {
        await db.skill
          .upsert({
            where: { workspaceId_slug: { workspaceId, slug: s.slug } },
            create: { ...s, workspaceId, userId: auth.userId, isBuiltin: true },
            update: {},
          })
          .catch(() => undefined)
      }
    }

    const skills = await db.skill.findMany({
      where: { workspaceId },
      orderBy: [{ isBuiltin: 'desc' }, { usageCount: 'desc' }, { createdAt: 'desc' }],
    })
    return ok({ skills: skills.map(serializeSkill) })
  })
}

export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    if (!rateLimit(`skill-create:${auth.userId}`, 10, 60_000)) {
      return fail('You are creating skills very quickly. Please wait a moment.', 429)
    }

    const body = await readJSON<{
      workspaceId?: string
      name?: string
      description?: string
      instructions?: string
      icon?: string
      color?: string
    }>(req)
    const workspaceId = body.workspaceId ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const name = (body.name ?? '').trim()
    if (!name || name.length > 60) return fail('Skill name must be 1–60 characters.')
    const description = (body.description ?? '').trim()
    if (description.length > 200) return fail('Description must be at most 200 characters.')
    const instructions = (body.instructions ?? '').trim()
    if (!instructions || instructions.length > 4000) {
      return fail('Instructions must be 1–4000 characters.')
    }

    const slug = await uniqueSkillSlug(workspaceId, slugify(name))
    const skill = await db.skill.create({
      data: {
        workspaceId,
        userId: auth.userId,
        name,
        slug,
        description,
        instructions,
        icon: (body.icon ?? '').trim() || 'sparkles',
        color: (body.color ?? '').trim() || 'blue',
      },
    })
    return ok(serializeSkill(skill))
  })
}
