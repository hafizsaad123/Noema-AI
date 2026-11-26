// AI artifact generation — the "build it for me" endpoint. Classifies the
// request into one of the five artifact kinds (unless the caller chose one),
// generates the full artifact with a strict per-kind system prompt, saves it,
// and returns the id. Generation can take a while — the route opts into the
// extended execution window.
import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { logActivity } from '@/lib/noema/ingest'
import { chat, chatJSON, recordUsage } from '@/lib/noema/ai'
import { asArtifactKind, deriveArtifactTitle, isValidArtifactKind, KIND_SYSTEM_PROMPTS, stripFences } from '@/lib/noema/artifacts'

export const maxDuration = 120

export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const body = await readJSON<{ workspaceId?: string; prompt?: string; kind?: string }>(req)
    const workspaceId = body.workspaceId ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const prompt = (body.prompt ?? '').trim().slice(0, 4000)
    if (prompt.length < 3) return fail('Describe what to build first.')

    // 1. Kind selection — an explicit choice wins; otherwise Noema AI classifies.
    let kind = asArtifactKind(undefined) // 'markdown'
    if (isValidArtifactKind(body.kind)) {
      kind = asArtifactKind(body.kind)
    } else {
      try {
        const picked = await chatJSON<{ kind?: string }>({
          messages: [
            {
              role: 'system',
              content:
                'You classify creative build requests into artifact kinds. Return strict JSON: {"kind": "html"|"react"|"markdown"|"mermaid"|"code"}. html = a standalone web page, landing page or UI mockup; react = an interactive React component to render live; markdown = a prose document (notes, plans, reports, specs); mermaid = a diagram, flowchart, timeline or roadmap; code = a script or algorithm with no visual preview.',
            },
            { role: 'user', content: `Request: ${prompt.slice(0, 600)}` },
          ],
        })
        kind = asArtifactKind(picked.kind)
      } catch {
        // Classification is best-effort — fall through to markdown.
      }
    }

    // 2. Generation with the strict per-kind rules.
    const generated = await chat({
      messages: [
        { role: 'system', content: KIND_SYSTEM_PROMPTS[kind] },
        { role: 'user', content: prompt },
      ],
      temperature: 0.4,
      maxTokens: 8000,
    })

    const content = stripFences(generated)
    if (!content) {
      return fail('Noema AI returned an empty artifact. Try rephrasing your request.')
    }

    const title = deriveArtifactTitle(prompt)
    const artifact = await db.artifact.create({
      data: {
        workspaceId,
        authorId: auth.userId,
        title,
        kind,
        content,
        // The originating request doubles as the card description.
        description: prompt.slice(0, 280) || null,
      },
    })

    await recordUsage(workspaceId, 'agent', `artifact:generate:${kind}`)
    await logActivity(workspaceId, auth.userId, 'agent', 'artifact', artifact.id, `Generated ${kind} artifact “${title}”`)
    return ok({ id: artifact.id, kind })
  })
}
