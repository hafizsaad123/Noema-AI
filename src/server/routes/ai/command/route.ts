// Noema AI command bar — the AI-first creation surface.
//
// One endpoint powers the dashboard command center. It classifies free-form
// input (or honors an explicit /skill), prepares a structured payload with
// full workspace awareness, executes it (create note / project / document,
// search, connect two things), and wires the new entity into the knowledge
// graph via the AI connection engine. Questions are routed back to the client
// which opens them in the full Noema AI experience.
import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, rateLimit, readJSON } from '@/lib/noema/api'
import { chatJSON, recordUsage } from '@/lib/noema/ai'
import { searchKnowledge } from '@/lib/noema/retrieval'
import { suggestConnections, createManualEdge, nodeTitles } from '@/lib/noema/graph'
import { startIngestion, logActivity } from '@/lib/noema/ingest'
import { hashContent } from '@/lib/noema/auth'

const MAX_TEXT = 6000
const MAX_ATTACHMENTS = 3
const MAX_ATTACHMENT_CHARS = 32_000
const PROJECT_PALETTE = ['#E8B400', '#251D00', '#0E7A4B', '#B8860B', '#D97706', '#DC2626', '#C2410C', '#7C7362'] as const

interface CommandAttachment {
  name?: string
  text?: string
}

interface StructuredPayload {
  intent?: string
  note?: { title?: string; tags?: string[]; summary?: string; content?: string }
  project?: { name?: string; description?: string; color?: string }
  document?: { title?: string; docType?: string; content?: string }
  projectId?: string | null
  query?: string | null
  connect?: { fromTitle?: string; toTitle?: string; kind?: string; reason?: string }
}

interface WorkspaceContext {
  projects: { id: string; name: string; description: string | null }[]
  items: { id: string; title: string; summary: string | null }[]
  docs: { id: string; title: string; docType: string }[]
}

async function gatherContext(workspaceId: string): Promise<WorkspaceContext> {
  const [projects, items, docs] = await Promise.all([
    db.project.findMany({
      where: { workspaceId },
      orderBy: { updatedAt: 'desc' },
      take: 20,
      select: { id: true, name: true, description: true },
    }),
    db.knowledgeItem.findMany({
      where: { workspaceId, deletedAt: null, archivedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 18,
      select: { id: true, title: true, summary: true },
    }),
    db.document.findMany({
      where: { workspaceId, deletedAt: null },
      orderBy: { updatedAt: 'desc' },
      take: 10,
      select: { id: true, title: true, docType: true },
    }),
  ])
  return { projects, items, docs }
}

function contextBlock(ctx: WorkspaceContext): string {
  const lines: string[] = []
  if (ctx.projects.length) {
    lines.push(`PROJECTS\n${ctx.projects.map((p) => `project | ${p.id} | ${p.name}${p.description ? ` — ${p.description.slice(0, 100)}` : ''}`).join('\n')}`)
  }
  if (ctx.items.length) {
    lines.push(`RECENT NOTES & FILES\n${ctx.items.map((i) => `note | ${i.id} | ${i.title}${i.summary ? ` — ${i.summary.slice(0, 100)}` : ''}`).join('\n')}`)
  }
  if (ctx.docs.length) {
    lines.push(`DOCUMENTS\n${ctx.docs.map((d) => `document | ${d.id} | ${d.title} (${d.docType})`).join('\n')}`)
  }
  return lines.join('\n\n') || '(the workspace is empty — everything will be the first of its kind)'
}

function attachmentBlock(attachments: CommandAttachment[]): string {
  if (attachments.length === 0) return ''
  return `\n\nATTACHED FILES (treat as primary material — preserve every fact)\n${attachments
    .map((a) => `— ${a.name ?? 'file'}:\n${(a.text ?? '').slice(0, 4000)}`)
    .join('\n\n')}`
}

const ENGINEER_PROMPT = `You are the command engine of Noema AI, an AI knowledge workspace. The user typed into the AI command bar. Decide what should happen and prepare the payload. Return JSON only.

Intents:
- "note" — the input is knowledge to capture right now. Structure it: a crisp title (<=80 chars), 3-6 short tags, a 1-2 sentence summary, and content — clean markdown that preserves EVERY fact, name, number and instruction the user gave or attached. Never invent; never drop.
- "project" — the input describes work that should become a project. name (<=60 chars), a 1-2 sentence description, color from the palette.
- "document" — the input asks for a drafted document. title, docType (brief|report|summary|plan|other), and content: a complete, well-structured markdown draft (300-900 words) that fully delivers what was asked.
- "question" — the input is a question (needs the full grounded answer experience). Set query to the rephrased question.
- "search" — the input wants to find existing items. Set query.
- "connect" — the input asks to link two existing things. fromTitle and toTitle must be EXACT titles chosen from the PROJECTS / NOTES / DOCUMENTS lists. Pick kind (related|similar|supports) and a short reason.

Rules:
- Set projectId ONLY when the input clearly refers to one of the listed projects (by name or unmistakable subject).
- Generated content (titles, summaries, drafts) must be in the user's language; JSON keys stay English.
- When unsure between note and question: if it asks something answerable from knowledge, prefer "question"; if it states/records/directs something, prefer "note".

Palette for project colors: ${PROJECT_PALETTE.join(' ')}

JSON shape:
{"intent":"note|project|document|question|search|connect",
 "note":{"title":"","tags":[],"summary":"","content":""},
 "project":{"name":"","description":"","color":"#B8860B"},
 "document":{"title":"","docType":"brief","content":""},
 "projectId":null,
 "query":null,
 "connect":{"fromTitle":"","toTitle":"","kind":"related","reason":""}}`

/** Connection pass that never throws — entity creation must not fail because of it. */
async function safeConnect(workspaceId: string, focusId: string) {
  try {
    return await suggestConnections(workspaceId, { focusId })
  } catch {
    return { created: [] as never[], considered: 0, skipped: 'AI unavailable' }
  }
}

export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    if (!rateLimit(`command:${auth.userId}`, 15, 60_000)) {
      return fail('Noema AI is catching up — wait a few seconds and try again.', 429)
    }

    const body = await readJSON<{
      text?: string
      mode?: 'note' | 'project' | 'document' | 'search' | 'connect'
      workspaceId?: string
      attachments?: CommandAttachment[]
    }>(req)

    const workspaceId = body.workspaceId ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const text = (body.text ?? '').trim().slice(0, MAX_TEXT)
    const attachments = (body.attachments ?? [])
      .slice(0, MAX_ATTACHMENTS)
      .map((a) => ({ name: String(a.name ?? 'file').slice(0, 80), text: String(a.text ?? '').slice(0, MAX_ATTACHMENT_CHARS) }))

    const mode = body.mode
    if (!text && !mode) return fail('Tell Noema AI what to do.')
    if ((mode === 'search' || mode === 'connect') && !text) {
      return fail(mode === 'search' ? 'What should Noema AI look for?' : 'Which two things should be connected?')
    }
    if (mode && mode !== 'search' && mode !== 'connect' && !text) {
      return fail('Add a few words — Noema AI will structure the rest.')
    }

    const ctx = await gatherContext(workspaceId)
    const validProjectIds = new Set(ctx.projects.map((p) => p.id))

    // ------------------------------------------------------------- classify
    let structured: StructuredPayload
    try {
      structured = await chatJSON<StructuredPayload>({
        messages: [
          { role: 'system', content: ENGINEER_PROMPT },
          {
            role: 'user',
            content: `${contextBlock(ctx)}${attachmentBlock(attachments)}\n\n${
              mode ? `EXPLICIT COMMAND: /${mode} — honor it exactly.` : 'USER INPUT'
            }:\n${text || '(empty — honor the explicit command)'}`,
          },
        ],
      })
    } catch {
      return fail('Noema AI could not process this right now. Please try again.', 502)
    }

    const intent = mode ?? (structured.intent ?? 'note')
    const projectId =
      structured.projectId && validProjectIds.has(structured.projectId) ? structured.projectId : null

    await recordUsage(workspaceId, 'llm', `ai-command:${intent}`)

    // ------------------------------------------------------------- question
    if (intent === 'question') {
      return ok({ type: 'question', text: (structured.query ?? text).slice(0, 500) })
    }

    // ------------------------------------------------------------- search
    if (intent === 'search') {
      const query = (structured.query ?? text).slice(0, 300)
      const hits = await searchKnowledge(query, { workspaceId, userId: auth.userId, limit: 8 })
      return ok({
        type: 'search',
        query,
        hits: hits.map((h) => ({
          itemId: h.itemId,
          title: h.title,
          contentType: h.contentType,
          status: h.status,
          snippet: h.snippet.slice(0, 300),
        })),
      })
    }

    // ------------------------------------------------------------- connect
    if (intent === 'connect') {
      const fromTitle = (structured.connect?.fromTitle ?? '').trim()
      const toTitle = (structured.connect?.toTitle ?? '').trim()
      const pool: { id: string; title: string }[] = [
        ...ctx.projects.map((p) => ({ id: p.id, title: p.name })),
        ...ctx.items.map((i) => ({ id: i.id, title: i.title })),
        ...ctx.docs.map((d) => ({ id: d.id, title: d.title })),
      ]
      const find = (t: string) => pool.find((p) => p.title.toLowerCase() === t.toLowerCase())
      const a = find(fromTitle)
      const b = find(toTitle)
      if (!a || !b || a.id === b.id) {
        return ok({
          type: 'connect',
          unresolved: true,
          message: `Noema AI couldn't confidently match${fromTitle ? ` “${fromTitle}”` : ''}${toTitle ? ` and “${toTitle}”` : ''} to items in this workspace. Open the graph to connect them by hand.`,
        })
      }
      const result = await createManualEdge(
        workspaceId,
        a.id,
        b.id,
        structured.connect?.kind ?? 'related',
        (structured.connect?.reason ?? '').slice(0, 120) || null
      )
      if ('error' in result) return fail(result.error, 400)
      const titles = await nodeTitles(workspaceId, [a.id, b.id])
      if (!result.existing) {
        await logActivity(workspaceId, auth.userId, 'edit', 'graph', result.edge.id, `Connected “${titles.get(a.id)?.title}” and “${titles.get(b.id)?.title}”`)
      }
      return ok({
        type: 'connect',
        edge: result.edge,
        from: { id: a.id, type: titles.get(a.id)?.type ?? 'note', title: titles.get(a.id)?.title ?? fromTitle },
        to: { id: b.id, type: titles.get(b.id)?.type ?? 'note', title: titles.get(b.id)?.title ?? toTitle },
        existing: result.existing,
        reason: structured.connect?.reason ?? null,
      })
    }

    // ------------------------------------------------------------- note
    if (intent === 'note') {
      const title = (structured.note?.title ?? (text.slice(0, 80) || 'Untitled note')).trim().slice(0, 80)
      const content = (structured.note?.content ?? text).trim()
      const tags = (structured.note?.tags ?? []).map((t) => String(t).slice(0, 24)).filter(Boolean).slice(0, 6)
      const summary = (structured.note?.summary ?? '').slice(0, 300) || null
      if (!content) return fail('The note ended up empty — add a little more.')

      const hash = hashContent(content)
      const dup = await db.knowledgeItem.findFirst({ where: { workspaceId, contentHash: hash, deletedAt: null } })
      if (dup) {
        return fail(`A very similar note already exists: “${dup.title}”. Not creating a duplicate.`, 409, { duplicateOf: dup.id })
      }

      const item = await db.knowledgeItem.create({
        data: {
          workspaceId,
          creatorId: auth.userId,
          title,
          content,
          summary,
          tags: JSON.stringify(tags),
          contentType: 'note',
          sourceType: 'agent',
          projectId,
          status: 'pending',
          contentHash: hash,
          visibility: 'workspace',
        },
      })
      startIngestion(item.id)
      await logActivity(workspaceId, auth.userId, 'agent', 'knowledge', item.id, `Noema AI captured a note “${title}”`)

      const connections = await safeConnect(workspaceId, item.id)
      const otherIds = connections.created.map((e) => (e.fromId === item.id ? e.toId : e.fromId))
      const titles = await nodeTitles(workspaceId, otherIds)
      return ok({
        type: 'note',
        item: { id: item.id, title, summary, tags, projectId, status: item.status },
        connections: connections.created.map((e) => {
          const otherId = e.fromId === item.id ? e.toId : e.fromId
          return {
            id: e.id,
            otherId,
            otherTitle: titles.get(otherId)?.title ?? 'Item',
            kind: e.kind,
            reason: e.reason,
          }
        }),
      })
    }

    // ------------------------------------------------------------- project
    if (intent === 'project') {
      const name = (structured.project?.name ?? (text.slice(0, 60) || 'New project')).trim().slice(0, 60)
      const description = (structured.project?.description ?? '').slice(0, 300) || null
      const color = PROJECT_PALETTE.includes((structured.project?.color ?? '') as (typeof PROJECT_PALETTE)[number])
        ? (structured.project?.color as string)
        : PROJECT_PALETTE[0]
      if (!name) return fail('The project needs a name.')

      const project = await db.project.create({
        data: { workspaceId, name, description, color, createdById: auth.userId },
      })
      await logActivity(workspaceId, auth.userId, 'agent', 'project', project.id, `Noema AI set up the project “${name}”`)

      const connections = await safeConnect(workspaceId, project.id)
      const otherIds = connections.created.map((e) => (e.fromId === project.id ? e.toId : e.fromId))
      const titles = await nodeTitles(workspaceId, otherIds)
      return ok({
        type: 'project',
        project: { id: project.id, name, description, color, status: project.status },
        connections: connections.created.map((e) => {
          const otherId = e.fromId === project.id ? e.toId : e.fromId
          return {
            id: e.id,
            otherId,
            otherTitle: titles.get(otherId)?.title ?? 'Item',
            kind: e.kind,
            reason: e.reason,
          }
        }),
      })
    }

    // ------------------------------------------------------------- document
    if (intent === 'document') {
      const title = (structured.document?.title ?? (text.slice(0, 80) || 'Untitled document')).trim().slice(0, 80)
      const docType = ['brief', 'report', 'summary', 'plan', 'other'].includes(structured.document?.docType ?? '')
        ? (structured.document?.docType as string)
        : 'other'
      const content = (structured.document?.content ?? '').trim()
      if (!content || content.length < 40) return fail('The draft came back too thin — try adding a little more detail.')

      const doc = await db.document.create({
        data: { workspaceId, authorId: auth.userId, title, content, docType, source: 'agent', projectId },
      })
      await logActivity(workspaceId, auth.userId, 'agent', 'document', doc.id, `Noema AI drafted a document “${title}”`)

      const connections = await safeConnect(workspaceId, doc.id)
      const otherIds = connections.created.map((e) => (e.fromId === doc.id ? e.toId : e.fromId))
      const titles = await nodeTitles(workspaceId, otherIds)
      return ok({
        type: 'document',
        document: { id: doc.id, title, docType, projectId },
        connections: connections.created.map((e) => {
          const otherId = e.fromId === doc.id ? e.toId : e.fromId
          return {
            id: e.id,
            otherId,
            otherTitle: titles.get(otherId)?.title ?? 'Item',
            kind: e.kind,
            reason: e.reason,
          }
        }),
      })
    }

    // Unknown intent — treat as note (safe default).
    return fail('Noema AI could not decide what to do with this. Try a /skill or rephrase.', 422)
  })
}
