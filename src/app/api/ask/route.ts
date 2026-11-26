// Ask Noema AI — the fully agentic chat pipeline.
//
// Access modes (user preference `aiAccessMode`):
//   none       — classic grounded Q&A only; no workspace writes.
//   permission — action requests are classified, structured and PROPOSED;
//                the user approves in the conversation before anything is created.
//   full       — action requests are executed immediately and reported.
//
// Question pipeline: auth → scope resolution → agentic retrieval (query
// expansion + lexical search, permission-filtered) → LLM rerank → grounded
// synthesis with [n] citations → citation validation.
//
// Two transports:
//   POST (JSON)          — single response, used by legacy clients.
//   POST { stream: true} — Server-Sent Events:
//       {"type":"meta",...} → {"type":"status",...}*
//       → {"type":"token",...}* → {"type":"done","message":{...}}
import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON, rateLimit } from '@/lib/noema/api'
import { agenticSearch, rerankWithLLM, safeJSON } from '@/lib/noema/retrieval'
import { chatStream, recordUsage } from '@/lib/noema/ai'
import { logActivity } from '@/lib/noema/ingest'
import { buildGroundedMessages } from '@/lib/noema/agents/orchestrator'
import { connectedSystemsContext } from '@/lib/noema/integrations'
import {
  classifyAction,
  executeAction,
  describeExecutedAction,
  describeProposedAction,
  normalizeAccessMode,
  type ActionIntent,
  type AiAccessMode,
} from '@/lib/noema/agent-actions'

interface AskBody {
  question?: string
  conversationId?: string
  workspaceId?: string
  projectId?: string | null
  itemId?: string | null
  skillId?: string | null
  stream?: boolean
}

interface Preflight {
  userId: string
  workspaceId: string
  conversationId: string
  question: string
  projectId: string | null
  itemId: string | null
  accessMode: AiAccessMode
  skill: { id: string; name: string } | null
  promptSuffix: string | null
}

/** Shared pre-flight: auth, limits, preferences, conversation, user message.
 *  Returns an error Response on failure, or the context for the pipeline. */
async function preflight(
  body: AskBody
): Promise<{ ctx?: Preflight; error?: ReturnType<typeof fail> }> {
  const auth = await requireAuth()
  if (!rateLimit(`ask:${auth.userId}`, 20, 60_000)) {
    return { error: fail('You are asking questions very quickly. Please wait a moment.', 429) }
  }

  const question = (body.question ?? '').trim()
  if (!question) return { error: fail('Enter a question.') }
  if (question.length > 4000) return { error: fail('Question is too long.') }

  const workspaceId = body.workspaceId ?? auth.activeWorkspaceId
  await requireWorkspaceAccess(workspaceId, auth.userId)

  // Agentic access mode — user preference, default "permission".
  const prefs = await db.userPreference.findUnique({ where: { userId: auth.userId } })
  const accessMode: AiAccessMode = normalizeAccessMode(prefs?.aiAccessMode ?? 'permission')

  // Optional skill preset — only applies if it belongs to this workspace and
  // is enabled (stale or disabled skillIds are ignored, not fatal).
  let skill: { id: string; name: string; instructions: string } | null = null
  if (body.skillId) {
    const found = await db.skill.findUnique({ where: { id: body.skillId } })
    if (found && found.workspaceId === workspaceId && found.enabled) {
      skill = { id: found.id, name: found.name, instructions: found.instructions }
    }
  }
  const skillPrompt = skill
    ? `ACTIVE SKILL — ${skill.name}: ${skill.instructions}`
    : null

  // Connected-systems awareness — enabled MCP servers and custom connectors
  // registered for this workspace are described to the model as context.
  const systemsContext = await connectedSystemsContext(workspaceId)
  const promptSuffix = [skillPrompt, systemsContext].filter(Boolean).join('\n\n') || null

  // Resolve or create conversation.
  let conversationId = body.conversationId ?? null
  if (conversationId) {
    const convo = await db.conversation.findUnique({ where: { id: conversationId } })
    if (!convo || convo.userId !== auth.userId || convo.workspaceId !== workspaceId) {
      return { error: fail('Conversation not found.', 404) }
    }
  } else {
    const convo = await db.conversation.create({
      data: {
        workspaceId,
        userId: auth.userId,
        title: question.slice(0, 80),
        projectId: body.projectId ?? null,
      },
    })
    conversationId = convo.id
  }

  // Store the user message.
  await db.message.create({
    data: { conversationId, role: 'user', content: question },
  })

  return {
    ctx: {
      userId: auth.userId,
      workspaceId,
      conversationId,
      question,
      projectId: body.projectId ?? null,
      itemId: body.itemId ?? null,
      accessMode,
      skill: skill ? { id: skill.id, name: skill.name } : null,
      promptSuffix,
    },
  }
}

export async function POST(req: Request) {
  return handle(async () => {
    const body = await readJSON<AskBody>(req)
    if (body.stream) return streamAsk(body)
    return jsonAsk(body)
  })
}

// ---------------------------------------------------------------------------
// Streaming transport (SSE)
// ---------------------------------------------------------------------------

function sseResponse(run: (send: (obj: unknown) => void) => Promise<void>): Response {
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false
      const send = (obj: unknown) => {
        if (closed) return
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`))
        } catch {
          closed = true
        }
      }
      try {
        await run(send)
      } catch (err) {
        send({ type: 'error', error: err instanceof Error ? err.message : 'Unexpected error' })
      } finally {
        closed = true
        controller.close()
      }
    },
  })
  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      'x-accel-buffering': 'no',
    },
  })
}

async function streamAsk(body: AskBody): Promise<Response> {
  // Pre-stream phase — errors here must be real HTTP errors (401/429/404…).
  const pre = await preflight(body)
  if (pre.error || !pre.ctx) return pre.error ?? fail('Enter a question.')
  const ctx = pre.ctx

  return sseResponse(async (send) => {
    // First event — the conversation this ask belongs to.
    send({ type: 'meta', conversationId: ctx.conversationId, accessMode: ctx.accessMode })

    // ------------------------------------------------------------------
    // Agentic routing — when the user allows actions, classify first.
    // ------------------------------------------------------------------
    if (ctx.accessMode !== 'none') {
      const intent = await classifyAction(ctx.workspaceId, ctx.question)

      if (intent.intent !== 'question') {
        await recordUsage(ctx.workspaceId, 'llm', `ask-route:${intent.intent}`)
        const saved = await handleActionIntent(ctx, intent)
        send({ type: 'done', message: serializeMessage(saved) })
        return
      }
    }

    // ------------------------------------------------------------------
    // Grounded answer path — streamed token by token.
    // ------------------------------------------------------------------
    send({ type: 'status', text: 'Searching your knowledge…' })
    const hits = await agenticSearch(ctx.question, {
      workspaceId: ctx.workspaceId,
      userId: ctx.userId,
      projectId: ctx.projectId,
      itemIds: ctx.itemId ? [ctx.itemId] : undefined,
      limit: 10,
    })

    send({
      type: 'status',
      text: hits.length ? `Reading ${hits.length} candidate${hits.length === 1 ? '' : 's'}…` : 'Thinking…',
    })
    const relevantIds =
      hits.length > 0
        ? await rerankWithLLM(
            ctx.question,
            hits.map((h) => ({ itemId: h.itemId, title: h.title, snippet: h.snippet }))
          )
        : new Set<string>()
    const selected = hits.filter((h) => relevantIds.has(h.itemId))

    const { message } = await synthesizeStreaming(ctx, selected, send)
    send({ type: 'done', message: serializeMessage(message) })
  })
}

// ---------------------------------------------------------------------------
// JSON transport (legacy + non-stream clients)
// ---------------------------------------------------------------------------

async function jsonAsk(body: AskBody): Promise<Response> {
  const pre = await preflight(body)
  if (pre.error || !pre.ctx) return pre.error ?? fail('Enter a question.')
  const ctx = pre.ctx

  // ------------------------------------------------------------------
  // Agentic routing — when the user allows actions, classify first.
  // ------------------------------------------------------------------
  if (ctx.accessMode !== 'none') {
    const intent = await classifyAction(ctx.workspaceId, ctx.question)

    if (intent.intent !== 'question') {
      await recordUsage(ctx.workspaceId, 'llm', `ask-route:${intent.intent}`)
      const saved = await handleActionIntent(ctx, intent)
      return ok({
        conversationId: ctx.conversationId,
        accessMode: ctx.accessMode,
        message: serializeMessage(saved),
      })
    }
  }

  // ------------------------------------------------------------------
  // Grounded answer path (all questions; everything when actions are off).
  // ------------------------------------------------------------------
  const hits = await agenticSearch(ctx.question, {
    workspaceId: ctx.workspaceId,
    userId: ctx.userId,
    projectId: ctx.projectId,
    itemIds: ctx.itemId ? [ctx.itemId] : undefined,
    limit: 10,
  })

  const relevantIds =
    hits.length > 0
      ? await rerankWithLLM(
          ctx.question,
          hits.map((h) => ({ itemId: h.itemId, title: h.title, snippet: h.snippet }))
        )
      : new Set<string>()
  const selected = hits.filter((h) => relevantIds.has(h.itemId))

  const { message } = await synthesizeStreaming(ctx, selected)
  return ok({
    conversationId: ctx.conversationId,
    accessMode: ctx.accessMode,
    message: serializeMessage(message),
  })
}

// ---------------------------------------------------------------------------
// Shared pipeline pieces
// ---------------------------------------------------------------------------

/** Execute (full) or propose (permission) a classified action and persist
 *  the assistant message. Shared by both transports. */
async function handleActionIntent(ctx: Preflight, intent: ActionIntent) {
  if (ctx.accessMode === 'full') {
    const result = await executeAction({
      workspaceId: ctx.workspaceId,
      userId: ctx.userId,
      intent,
      fallbackText: ctx.question,
      projectId: ctx.projectId,
    })
    if (result.ok) {
      const content = describeExecutedAction(result.action, 'full')
      const saved = await db.message.create({
        data: {
          conversationId: ctx.conversationId,
          role: 'assistant',
          content,
          grounded: false,
          actionData: JSON.stringify({
            status: 'executed',
            intent,
            result: result.action,
          }),
        },
      })
      await db.conversation.update({
        where: { id: ctx.conversationId },
        data: { updatedAt: new Date() },
      })
      await logActivity(
        ctx.workspaceId,
        ctx.userId,
        'agent',
        'conversation',
        ctx.conversationId,
        `Noema AI created a ${result.action.type} “${result.action.title}” from the chat`
      )
      return saved
    }
    // Execution failed — an honest failure message.
    const failed = await db.message.create({
      data: {
        conversationId: ctx.conversationId,
        role: 'assistant',
        content: `I couldn't complete that action: ${result.error}\n\nHere's what I understood, in case you want to try another way:\n\n> ${(intent.note?.content ?? intent.project?.description ?? intent.document?.content ?? ctx.question).slice(0, 600)}`,
        grounded: false,
        actionData: JSON.stringify({ status: 'failed', intent }),
      },
    })
    await db.conversation.update({
      where: { id: ctx.conversationId },
      data: { updatedAt: new Date() },
    })
    return failed
  }

  // accessMode === 'permission' — propose, don't touch the workspace.
  const content = describeProposedAction(intent)
  const saved = await db.message.create({
    data: {
      conversationId: ctx.conversationId,
      role: 'assistant',
      content,
      grounded: false,
      actionData: JSON.stringify({ status: 'proposed', intent }),
    },
  })
  await db.conversation.update({
    where: { id: ctx.conversationId },
    data: { updatedAt: new Date() },
  })
  return saved
}

/** Grounded synthesis with optional token streaming; persists the assistant
 *  message with validated citations. Identical prompts for both transports. */
async function synthesizeStreaming(
  ctx: Preflight,
  selected: {
    itemId: string
    title: string
    snippet: string
    contentType: string
    section?: string | null
  }[],
  send?: (obj: unknown) => void
) {
  // Conversation context (follow-ups) — last 6 messages.
  const history = await db.message.findMany({
    where: { conversationId: ctx.conversationId },
    orderBy: { createdAt: 'desc' },
    take: 6,
  })
  const recent = history.reverse().slice(0, -1) // exclude the just-added question

  // Agentic awareness — when the user allows actions, the model may suggest
  // them in prose (never executes anything on its own in this path).
  const agenticNote =
    ctx.accessMode === 'none'
      ? 'The user has disabled agent actions (read-only mode). If they ask you to create, save or organize something, explain briefly that actions are currently turned off in their Noema AI access settings, and include the content they wanted saved so they can copy it. Never claim anything was created.'
      : ctx.accessMode === 'permission'
        ? 'If the user asks you to create/save/organize something, tell them you can do it and that they can approve the action — but do not pretend it already happened.'
        : 'You can create notes, projects and documents immediately when asked — the system will execute them for you. Speak as though requested actions will be carried out.'

  let text: string

  if (recent.length >= 2) {
    // Follow-up: give the model prior turns for conversational context.
    const contextBlock = selected
      .map((h, i) => `[${i + 1}] ${h.title} (${h.contentType})\n${h.snippet}`)
      .join('\n\n---\n\n')
    const historyBlock = recent
      .map((m) => `${m.role === 'user' ? 'User' : 'NOEMA'}: ${m.content.slice(0, 700)}`)
      .join('\n')
    const skillPrefix = ctx.skill ? 'Answer in the style and structure required by the active skill.\n\n' : ''
    const systemPrompt =
      'You are Noema AI, an agentic knowledge assistant answering a follow-up question. Use the conversation history for context and the numbered workspace sources for evidence. Cite sources inline as [1], [2]. If the sources and history are insufficient, say so plainly. Do not fabricate citations. Keep the answer focused and useful.\n\n' +
      agenticNote +
      (ctx.promptSuffix ? `\n\n${ctx.promptSuffix}` : '')
    text = await chatStream(
      {
        thinking: true,
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: `${skillPrefix}Conversation so far:\n${historyBlock}\n\nWorkspace sources:\n\n${contextBlock || '(none found)'}\n\nFollow-up question: ${ctx.question}`,
          },
        ],
      },
      send ? (delta) => send({ type: 'token', text: delta }) : undefined
    )
    const saved = await persistAnswer(ctx, selected, text)
    return { message: saved }
  }

  // First question — the shared grounded prompt (identical to agents),
  // with the access-mode awareness appended.
  const built = buildGroundedMessages(ctx.question, selected, ctx.promptSuffix ?? undefined)
  const systemPrompt = built.messages[0].content + '\n\n' + agenticNote
  text = await chatStream(
    {
      thinking: true,
      messages: [
        { role: 'system', content: systemPrompt },
        ...built.messages.slice(1),
      ],
    },
    send ? (delta) => send({ type: 'token', text: delta }) : undefined
  )
  const saved = await persistAnswer(ctx, selected, text)
  return { message: saved }
}

async function persistAnswer(
  ctx: Preflight,
  selected: {
    itemId: string
    title: string
    snippet: string
    contentType: string
    section?: string | null
  }[],
  text: string
) {
  const citations = selected.map((h) => ({
    itemId: h.itemId,
    title: h.title,
    snippet: h.snippet.slice(0, 420),
    contentType: h.contentType,
    section: h.section,
  }))

  const saved = await db.message.create({
    data: {
      conversationId: ctx.conversationId,
      role: 'assistant',
      content: text,
      citations: JSON.stringify(citations),
      grounded: citations.length > 0,
    },
  })

  await db.conversation.update({
    where: { id: ctx.conversationId },
    data: { updatedAt: new Date() },
  })
  await recordUsage(ctx.workspaceId, 'llm', 'ask')
  if (ctx.skill) {
    await db.skill.update({
      where: { id: ctx.skill.id },
      data: { usageCount: { increment: 1 } },
    })
  }
  await logActivity(
    ctx.workspaceId,
    ctx.userId,
    'agent',
    'conversation',
    ctx.conversationId,
    citations.length
      ? `Answered a question using ${citations.length} source${citations.length === 1 ? '' : 's'}`
      : 'Answered a question from general knowledge'
  )
  return saved
}

function serializeMessage(m: {
  id: string
  role: string
  content: string
  citations: string | null
  grounded: boolean
  feedback: string | null
  actionData: string | null
  createdAt: Date
}) {
  return {
    id: m.id,
    role: m.role,
    content: m.content,
    citations: safeJSON(m.citations) ?? [],
    grounded: m.grounded,
    feedback: m.feedback,
    action: safeJSON<{
      status: 'proposed' | 'executed' | 'declined' | 'failed'
      intent: ActionIntent
      result?: { id: string; type: string; title: string; url: string; detail: string; connections: { otherTitle: string; kind: string }[] }
    } | null>(m.actionData ?? undefined) ?? null,
    createdAt: m.createdAt,
  }
}
