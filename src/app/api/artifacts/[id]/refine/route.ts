// AI artifact refinement — the Claude-artifact feel: send an instruction
// ("make the hero taller", "switch to a dark theme"), Noema AI returns the
// FULL updated artifact, and it is saved in place.
import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { logActivity } from '@/lib/noema/ingest'
import { chat, recordUsage } from '@/lib/noema/ai'
import { asArtifactKind, KIND_SYSTEM_PROMPTS, stripFences } from '@/lib/noema/artifacts'

export const maxDuration = 120

interface Params {
  params: Promise<{ id: string }>
}

export async function POST(req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const artifact = await db.artifact.findUnique({ where: { id } })
    if (!artifact || artifact.deletedAt) return fail('Artifact not found.', 404)
    await requireWorkspaceAccess(artifact.workspaceId, auth.userId)

    const body = await readJSON<{ instruction?: string }>(req)
    const instruction = (body.instruction ?? '').trim().slice(0, 2000)
    if (instruction.length < 3) return fail('Tell Noema AI what to change.')

    const kind = asArtifactKind(artifact.kind)
    const refined = await chat({
      messages: [
        {
          role: 'system',
          content: `You are refining an artifact of kind "${kind}". Return the FULL updated artifact content only — apply the instruction while preserving every part it does not affect. ${KIND_SYSTEM_PROMPTS[kind]}`,
        },
        {
          role: 'user',
          content: `Current artifact:\n\n${artifact.content.slice(0, 60_000)}\n\nInstruction: ${instruction}`,
        },
      ],
      temperature: 0.4,
      maxTokens: 8000,
    })

    const content = stripFences(refined)
    if (!content) {
      return fail('Noema AI could not refine this artifact. Try a different instruction.')
    }

    await db.artifact.update({ where: { id }, data: { content } })
    await recordUsage(artifact.workspaceId, 'agent', `artifact:refine:${kind}`)
    await logActivity(artifact.workspaceId, auth.userId, 'agent', 'artifact', id, `Refined artifact “${artifact.title}”`)
    return ok({ content })
  })
}
