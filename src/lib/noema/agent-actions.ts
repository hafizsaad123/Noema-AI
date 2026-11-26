// Noema AI agentic actions — shared by the Ask pipeline (and available to any
// future surface). Classifies free-form input into an action intent, and
// executes note / project / document creation with knowledge-graph wiring.
//
// Access modes (user preference `aiAccessMode`):
//   none       — Noema AI answers and drafts, but never writes to the workspace
//   permission — actions are proposed to the user for explicit approval
//   full       — actions execute immediately and are reported back
import { db } from '@/lib/db'
import { chatJSON, recordUsage } from '@/lib/noema/ai'
import { suggestConnections, nodeTitles } from '@/lib/noema/graph'
import { startIngestion, logActivity } from '@/lib/noema/ingest'
import { hashContent } from '@/lib/noema/auth'

export type AiAccessMode = 'none' | 'permission' | 'full'

export const AI_ACCESS_MODES: AiAccessMode[] = ['none', 'permission', 'full']

export function normalizeAccessMode(value: unknown): AiAccessMode {
  return AI_ACCESS_MODES.includes(value as AiAccessMode) ? (value as AiAccessMode) : 'permission'
}

export const ACCESS_MODE_LABELS: Record<AiAccessMode, { title: string; short: string }> = {
  none: { title: 'No actions', short: 'Read-only' },
  permission: { title: 'Actions with permission', short: 'Ask first' },
  full: { title: 'Full permission', short: 'Full access' },
}

const PROJECT_PALETTE = ['#E8B400', '#251D00', '#0E7A4B', '#B8860B', '#D97706', '#DC2626', '#C2410C', '#7C7362'] as const

// ---------------------------------------------------------------------------
// Classification
// ---------------------------------------------------------------------------

export interface ActionIntent {
  intent: 'question' | 'note' | 'project' | 'document'
  note?: { title?: string; tags?: string[]; summary?: string; content?: string }
  project?: { name?: string; description?: string; color?: string }
  document?: { title?: string; docType?: string; content?: string }
}

const CLASSIFIER_PROMPT = `You are the action router of Noema AI, an agentic knowledge assistant. Decide whether the user's message is a request to ACT (create something) or a QUESTION to answer.

Intents:
- "note" — the message is knowledge to capture and save right now (a thought, meeting info, a fact to remember, "save/note/remember this…"). Structure it: title (<=80 chars), 3-6 short tags, 1-2 sentence summary, and content — clean markdown preserving EVERY fact, name, number and instruction. Never invent; never drop.
- "project" — the message describes work that should become a project (e.g. "create a project for the launch"). name (<=60 chars), 1-2 sentence description, color from the palette.
- "document" — the message asks for a drafted document (brief, report, plan…). title, docType (brief|report|summary|plan|other), content: a complete, well-structured markdown draft (300-900 words).
- "question" — anything else: questions, requests for analysis, summaries, explanations, conversation.

Rules:
- "Summarize X" / "What is…" / "Explain…" / "Compare…" are QUESTIONS, not documents.
- A document is only intended when the user explicitly asks for a written deliverable ("write a brief", "draft a report", "create a plan document").
- "Find / search / locate / look up / show me / retrieve X" requests are QUESTIONS — they retrieve existing knowledge from the workspace; NEVER classify them as note, project or document.
- Generated content must be in the user's language; JSON keys stay English.

Palette for project colors: ${PROJECT_PALETTE.join(' ')}

JSON shape:
{"intent":"question|note|project|document",
 "note":{"title":"","tags":[],"summary":"","content":""},
 "project":{"name":"","description":"","color":"#B8860B"},
 "document":{"title":"","docType":"brief","content":""}}`

/** Lightweight workspace context so classifiers can disambiguate references. */
async function contextTitles(workspaceId: string): Promise<string> {
  const [projects, items, docs] = await Promise.all([
    db.project.findMany({ where: { workspaceId }, take: 10, select: { name: true } }),
    db.knowledgeItem.findMany({
      where: { workspaceId, deletedAt: null, archivedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { title: true },
    }),
    db.document.findMany({ where: { workspaceId, deletedAt: null }, take: 6, select: { title: true } }),
  ])
  const lines = [
    projects.length ? `PROJECTS: ${projects.map((p) => p.name).join('; ')}` : '',
    items.length ? `RECENT NOTES: ${items.map((i) => i.title).join('; ')}` : '',
    docs.length ? `DOCUMENTS: ${docs.map((d) => d.title).join('; ')}` : '',
  ].filter(Boolean)
  return lines.join('\n') || '(workspace is empty)'
}

/** Classify a user message. Falls back to "question" on any failure. */
export async function classifyAction(
  workspaceId: string,
  text: string
): Promise<ActionIntent> {
  try {
    const result = await chatJSON<ActionIntent>({
      messages: [
        { role: 'system', content: CLASSIFIER_PROMPT },
        {
          role: 'user',
          content: `${await contextTitles(workspaceId)}\n\nUSER MESSAGE:\n${text.slice(0, 6000)}`,
        },
      ],
    })
    if (result && AI_ACTIONS.includes(result.intent)) return result
    return { intent: 'question' }
  } catch {
    return { intent: 'question' }
  }
}

const AI_ACTIONS = ['question', 'note', 'project', 'document'] as const

// ---------------------------------------------------------------------------
// Execution
// ---------------------------------------------------------------------------

export interface ExecutedAction {
  type: 'note' | 'project' | 'document'
  id: string
  title: string
  url: string
  detail: string
  connections: { id: string; otherId: string; otherTitle: string; kind: string; reason: string | null }[]
}

/** Connection pass that never throws — entity creation must not fail because of it. */
async function safeConnect(workspaceId: string, focusId: string) {
  try {
    return await suggestConnections(workspaceId, { focusId })
  } catch {
    return { created: [] as never[], considered: 0, skipped: 'AI unavailable' }
  }
}

async function connectionPayload(workspaceId: string, focusId: string) {
  const connections = await safeConnect(workspaceId, focusId)
  const otherIds = connections.created.map((e) => (e.fromId === focusId ? e.toId : e.fromId))
  const titles = await nodeTitles(workspaceId, otherIds)
  return connections.created.map((e) => {
    const otherId = e.fromId === focusId ? e.toId : e.fromId
    return {
      id: e.id,
      otherId,
      otherTitle: titles.get(otherId)?.title ?? 'Item',
      kind: e.kind,
      reason: e.reason,
    }
  })
}

export interface ExecuteActionInput {
  workspaceId: string
  userId: string
  intent: ActionIntent
  fallbackText: string
  projectId?: string | null
}

/** Execute a classified action. Returns the created entity, or an error string. */
export async function executeAction(
  input: ExecuteActionInput
): Promise<{ ok: true; action: ExecutedAction } | { ok: false; error: string }> {
  const { workspaceId, userId, intent, fallbackText } = input
  const projectId = input.projectId ?? null

  if (intent.intent === 'note') {
    const title = (intent.note?.title ?? (fallbackText.slice(0, 80) || 'Untitled note')).trim().slice(0, 80)
    const content = (intent.note?.content ?? fallbackText).trim()
    const tags = (intent.note?.tags ?? []).map((t) => String(t).slice(0, 24)).filter(Boolean).slice(0, 6)
    const summary = (intent.note?.summary ?? '').slice(0, 300) || null
    if (!content) return { ok: false, error: 'The note ended up empty — add a little more detail.' }

    const hash = hashContent(content)
    const dup = await db.knowledgeItem.findFirst({ where: { workspaceId, contentHash: hash, deletedAt: null } })
    if (dup) {
      return { ok: false, error: `A very similar note already exists: “${dup.title}”.` }
    }

    const item = await db.knowledgeItem.create({
      data: {
        workspaceId,
        creatorId: userId,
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
    await logActivity(workspaceId, userId, 'agent', 'knowledge', item.id, `Noema AI captured a note “${title}”`)
    await recordUsage(workspaceId, 'llm', 'ask-action:note')

    return {
      ok: true,
      action: {
        type: 'note',
        id: item.id,
        title,
        url: `/app/knowledge/${item.id}`,
        detail: summary ?? content.slice(0, 160),
        connections: await connectionPayload(workspaceId, item.id),
      },
    }
  }

  if (intent.intent === 'project') {
    const name = (intent.project?.name ?? (fallbackText.slice(0, 60) || 'New project')).trim().slice(0, 60)
    const description = (intent.project?.description ?? '').slice(0, 300) || null
    const color = PROJECT_PALETTE.includes((intent.project?.color ?? '') as (typeof PROJECT_PALETTE)[number])
      ? (intent.project?.color as string)
      : PROJECT_PALETTE[0]
    if (!name) return { ok: false, error: 'The project needs a name.' }

    const project = await db.project.create({
      data: { workspaceId, name, description, color, createdById: userId },
    })
    await logActivity(workspaceId, userId, 'agent', 'project', project.id, `Noema AI set up the project “${name}”`)
    await recordUsage(workspaceId, 'llm', 'ask-action:project')

    return {
      ok: true,
      action: {
        type: 'project',
        id: project.id,
        title: name,
        url: `/app/projects/${project.id}`,
        detail: description ?? 'New project',
        connections: await connectionPayload(workspaceId, project.id),
      },
    }
  }

  if (intent.intent === 'document') {
    const title = (intent.document?.title ?? (fallbackText.slice(0, 80) || 'Untitled document')).trim().slice(0, 80)
    const docType = ['brief', 'report', 'summary', 'plan', 'other'].includes(intent.document?.docType ?? '')
      ? (intent.document?.docType as string)
      : 'other'
    const content = (intent.document?.content ?? '').trim()
    if (!content || content.length < 40) {
      return { ok: false, error: 'The draft came back too thin — try adding a little more detail.' }
    }

    const doc = await db.document.create({
      data: { workspaceId, authorId: userId, title, content, docType, source: 'agent', projectId },
    })
    await logActivity(workspaceId, userId, 'agent', 'document', doc.id, `Noema AI drafted a document “${title}”`)
    await recordUsage(workspaceId, 'llm', 'ask-action:document')

    return {
      ok: true,
      action: {
        type: 'document',
        id: doc.id,
        title,
        url: `/app/documents/${doc.id}`,
        detail: `A ${docType} document was drafted and saved.`,
        connections: await connectionPayload(workspaceId, doc.id),
      },
    }
  }

  return { ok: false, error: 'Unknown action.' }
}

// ---------------------------------------------------------------------------
// Presentation — assistant-facing markdown for action results
// ---------------------------------------------------------------------------

export function describeExecutedAction(action: ExecutedAction, mode: AiAccessMode): string {
  const what =
    action.type === 'note'
      ? `captured the note **“${action.title}”**`
      : action.type === 'project'
        ? `set up the project **“${action.title}”**`
        : `drafted the document **“${action.title}”**`
  const links = action.connections
    .slice(0, 4)
    .map((c) => `“${c.otherTitle}” (${c.kind})`)
    .join(', ')
  const lines = [
    `Done — I ${what}.`,
    '',
    `> ${action.detail}`,
    '',
    action.connections.length
      ? `I also connected it to ${links} in your knowledge graph.`
      : 'No existing items felt related enough to connect — the graph will grow as you add more.',
  ]
  if (mode === 'full') {
    lines.push('', '*(Full access is on — I acted right away. You can change this anytime below or in Settings.)*')
  }
  return lines.join('\n')
}

export function describeProposedAction(intent: ActionIntent): string {
  if (intent.intent === 'note') {
    const title = intent.note?.title ?? 'a new note'
    return `This looks like something to remember. I've structured it as a note — **“${title}”**${intent.note?.tags?.length ? ` tagged ${intent.note.tags.map((t) => `\`${t}\``).join(', ')}` : ''}. Approve below and I'll save it to your library.`
  }
  if (intent.intent === 'project') {
    const name = intent.project?.name ?? 'a new project'
    return `This sounds like a new piece of work. I've prepared the project **“${name}”**${intent.project?.description ? ` — ${intent.project.description}` : ''}. Approve below and I'll create it.`
  }
  if (intent.intent === 'document') {
    const title = intent.document?.title ?? 'a new document'
    return `I can draft this as a document — **“${title}”**. Approve below and I'll write and save it.`
  }
  return 'I can do this for you — approve below to proceed.'
}
