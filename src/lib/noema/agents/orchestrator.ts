// NOEMA agent orchestration.
//
// A modular orchestrator executes bounded workflows as persistent, observable
// tasks. Every step transition is stored in the database (survives refreshes),
// tools come from a fixed allowlist, and consequential actions pause for
// explicit user approval via AgentApproval records.
//
// Workflows:
//   retrieval           — answer a question from workspace knowledge (cited)
//   research            — plan research, search the web, synthesize a report
//   organization        — suggest metadata/relationships for recent items
//   document            — draft a document grounded in workspace knowledge
//   project-intelligence— summarize a project's state, decisions, open questions
import { db } from '@/lib/db'
import { chat, chatJSON, webSearch, readPage, recordUsage } from '../ai'
import { agenticSearch, searchKnowledge, rerankWithLLM } from '../retrieval'
import { logActivity, notifyUser } from '../ingest'

export type WorkflowId =
  | 'retrieval'
  | 'research'
  | 'organization'
  | 'document'
  | 'project-intelligence'

interface StepSpec {
  name: string
  description: string
  tool?: string
}

interface PlanStep extends StepSpec {
  id: string
}

// ---------------------------------------------------------------------------
// Task creation
// ---------------------------------------------------------------------------

export async function classifyRequest(request: string): Promise<WorkflowId> {
  try {
    const out = await chatJSON<{ workflow: WorkflowId }>({
      messages: [
        {
          role: 'system',
          content:
            'Classify the user request into exactly one workflow id:\n' +
            '- "retrieval": find/synthesize/answer from existing knowledge (questions about their stuff)\n' +
            '- "research": investigate a topic, compare options, gather new information from the web\n' +
            '- "organization": organize, tag, categorize, deduplicate, structure existing knowledge\n' +
            '- "document": create/write a brief, report, plan, summary, proposal, or outline\n' +
            '- "project-intelligence": summarize progress/status/decisions/risks of a project\n' +
            'Return JSON: {"workflow": "id"}',
        },
        { role: 'user', content: request.slice(0, 2000) },
      ],
      temperature: 0,
    })
    const valid: WorkflowId[] = [
      'retrieval',
      'research',
      'organization',
      'document',
      'project-intelligence',
    ]
    if (valid.includes(out.workflow)) return out.workflow
  } catch {
    // fall through
  }
  return 'retrieval'
}

const WORKFLOW_LABELS: Record<WorkflowId, string> = {
  retrieval: 'Knowledge retrieval',
  research: 'Research',
  organization: 'Organization',
  document: 'Document creation',
  'project-intelligence': 'Project intelligence',
}

export async function createTask(params: {
  workspaceId: string
  userId: string
  request: string
  projectId?: string | null
  workflow?: WorkflowId
}) {
  const workflow = params.workflow ?? (await classifyRequest(params.request))
  const title = `${WORKFLOW_LABELS[workflow]}: ${params.request.slice(0, 60)}${params.request.length > 60 ? '…' : ''}`

  const task = await db.agentTask.create({
    data: {
      workspaceId: params.workspaceId,
      userId: params.userId,
      title,
      request: params.request,
      workflow,
      projectId: params.projectId ?? null,
      status: 'queued',
    },
  })

  await logActivity(
    params.workspaceId,
    params.userId,
    'agent',
    'agent_task',
    task.id,
    `Started ${WORKFLOW_LABELS[workflow].toLowerCase()} task`
  )

  // Fire-and-forget execution.
  void runTask(task.id).catch(async (err) => {
    await db.agentTask
      .update({
        where: { id: task.id },
        data: {
          status: 'failed',
          error: err instanceof Error ? err.message : 'Task failed',
          completedAt: new Date(),
        },
      })
      .catch(() => undefined)
  })

  return task
}

// ---------------------------------------------------------------------------
// Execution engine
// ---------------------------------------------------------------------------

async function runTask(taskId: string): Promise<void> {
  const task = await db.agentTask.findUnique({ where: { id: taskId } })
  if (!task || task.status === 'cancelled' || task.status === 'completed') return

  await db.agentTask.update({
    where: { id: taskId },
    data: { status: 'running', startedAt: new Date() },
  })

  try {
    const plan = await buildPlan(task)
    await db.agentTask.update({
      where: { id: taskId },
      data: { plan: JSON.stringify(plan.map(({ id, ...s }) => ({ id, ...s }))) },
    })
    // Create step records.
    for (const [i, step] of plan.entries()) {
      await db.agentStep.create({
        data: {
          taskId,
          stepIndex: i,
          name: step.name,
          description: step.description,
          toolName: step.tool ?? null,
        },
      })
    }

    await executeWorkflow(task.id)
  } catch (err) {
    await db.agentTask.update({
      where: { id: taskId },
      data: {
        status: 'failed',
        error: err instanceof Error ? err.message : 'Task failed',
        completedAt: new Date(),
      },
    })
    await notifyUser(
      task.userId,
      'agent',
      'Agent task failed',
      err instanceof Error ? err.message : undefined,
      `#/app/agents/${taskId}`
    )
  }
}

async function buildPlan(task: {
  id: string
  workflow: string
  request: string
}): Promise<PlanStep[]> {
  const plans: Record<WorkflowId, PlanStep[]> = {
    retrieval: [
      { id: 'search', name: 'Search workspace', description: 'Find knowledge relevant to the request', tool: 'search_knowledge' },
      { id: 'select', name: 'Select sources', description: 'Judge which sources are relevant', tool: 'llm_rerank' },
      { id: 'synthesize', name: 'Synthesize answer', description: 'Compose a grounded answer with citations', tool: 'llm_reasoning' },
    ],
    research: [
      { id: 'plan', name: 'Plan research', description: 'Break the topic into research questions', tool: 'llm_reasoning' },
      { id: 'search-web', name: 'Search the web', description: 'Gather sources for each research question', tool: 'web_search' },
      { id: 'read', name: 'Read key sources', description: 'Extract content from the most promising pages', tool: 'page_reader' },
      { id: 'synthesize', name: 'Synthesize findings', description: 'Compare evidence and draft the report', tool: 'llm_reasoning' },
      { id: 'approval', name: 'Save report', description: 'Await approval, then save the research report to knowledge', tool: 'save_knowledge' },
    ],
    organization: [
      { id: 'scan', name: 'Scan recent knowledge', description: 'Load recent items lacking enrichment', tool: 'load_knowledge' },
      { id: 'analyze', name: 'Analyze & suggest', description: 'Propose topics, tags, and relationships', tool: 'llm_reasoning' },
      { id: 'approval', name: 'Apply suggestions', description: 'Await approval, then apply accepted metadata', tool: 'update_knowledge' },
    ],
    document: [
      { id: 'search', name: 'Gather context', description: 'Collect workspace knowledge for the document', tool: 'search_knowledge' },
      { id: 'draft', name: 'Draft document', description: 'Write the document grounded in collected context', tool: 'llm_reasoning' },
      { id: 'approval', name: 'Save document', description: 'Await approval, then create the document', tool: 'save_document' },
    ],
    'project-intelligence': [
      { id: 'collect', name: 'Collect project state', description: 'Load project knowledge, decisions, and activity', tool: 'load_project' },
      { id: 'synthesize', name: 'Analyze project', description: 'Summarize progress, decisions, risks, open questions', tool: 'llm_reasoning' },
      { id: 'approval', name: 'Save summary', description: 'Await approval, then save the project summary', tool: 'save_knowledge' },
    ],
  }
  return plans[task.workflow as WorkflowId] ?? plans.retrieval
}

// Step helpers -------------------------------------------------------------

async function getStep(taskId: string, stepId: string) {
  return db.agentStep.findFirst({ where: { taskId, id: stepId } })
}

async function beginStep(taskId: string, stepId: string) {
  await db.agentStep.update({
    where: { id: stepId },
    data: { status: 'running', startedAt: new Date() },
  })
}

async function completeStep(
  stepId: string,
  output: Record<string, unknown>
) {
  await db.agentStep.update({
    where: { id: stepId },
    data: { status: 'completed', completedAt: new Date(), output: JSON.stringify(output) },
  })
}

async function failStep(stepId: string, error: string) {
  await db.agentStep.update({
    where: { id: stepId },
    data: { status: 'failed', completedAt: new Date(), output: JSON.stringify({ error }) },
  })
}

/** Mark a step as intentionally not run (e.g. a connector was disconnected). */
async function skipStep(stepId: string, output: Record<string, unknown>) {
  await db.agentStep.update({
    where: { id: stepId },
    data: { status: 'skipped', completedAt: new Date(), output: JSON.stringify(output) },
  })
}

async function stepsFor(taskId: string) {
  return db.agentStep.findMany({ where: { taskId }, orderBy: { stepIndex: 'asc' } })
}

/** Create an approval gate and mark task as waiting. Returns approval row. */
async function requestApproval(
  taskId: string,
  stepId: string,
  action: string,
  details: Record<string, unknown>
) {
  await db.agentStep.update({
    where: { id: stepId },
    data: { status: 'waiting_approval' },
  })
  const approval = await db.agentApproval.create({
    data: { taskId, stepId, action, details: JSON.stringify(details) },
  })
  await db.agentTask.update({
    where: { id: taskId },
    data: { status: 'waiting_approval' },
  })
  await notifyUser(
    (await db.agentTask.findUnique({ where: { id: taskId } }))!.userId,
    'agent',
    'Agent task needs your approval',
    'A consequential action is waiting for your review.',
    `#/app/agents/${taskId}`
  )
  return approval
}

// Cancellation checkpoints ---------------------------------------------------

async function assertNotCancelled(taskId: string) {
  const t = await db.agentTask.findUnique({ where: { id: taskId } })
  if (!t || t.status === 'cancelled') {
    throw new Error('Task was cancelled')
  }
}

// ---------------------------------------------------------------------------
// Workflow implementations
// ---------------------------------------------------------------------------

async function executeWorkflow(taskId: string): Promise<void> {
  const task = (await db.agentTask.findUnique({ where: { id: taskId } }))!
  const workflow = task.workflow as WorkflowId
  switch (workflow) {
    case 'retrieval':
      return runRetrieval(task.id)
    case 'research':
      return runResearch(task.id)
    case 'organization':
      return runOrganization(task.id)
    case 'document':
      return runDocument(task.id)
    case 'project-intelligence':
      return runProjectIntelligence(task.id)
  }
}

interface Ctx {
  task: {
    id: string
    workspaceId: string
    userId: string
    request: string
    projectId: string | null
  }
  data: Record<string, unknown>
}

async function loadCtx(taskId: string): Promise<Ctx> {
  const task = (await db.agentTask.findUnique({ where: { id: taskId } }))!
  return { task, data: {} }
}

async function finishTask(
  taskId: string,
  result: Record<string, unknown>,
  summary: string
) {
  await db.agentTask.update({
    where: { id: taskId },
    data: {
      status: 'completed',
      result: JSON.stringify(result),
      summary,
      completedAt: new Date(),
    },
  })
  const task = (await db.agentTask.findUnique({ where: { id: taskId } }))!
  await notifyUser(
    task.userId,
    'agent',
    'Agent task completed',
    summary,
    `#/app/agents/${taskId}`
  )
}

// -- Knowledge retrieval workflow ---------------------------------------------

async function runRetrieval(taskId: string) {
  const { task } = await loadCtx(taskId)
  const steps = await stepsFor(taskId)
  const searchStep = steps[0]
  const selectStep = steps[1]
  const synthStep = steps[2]

  // 1. Search — agentic: the request is expanded into complementary queries
  // first so imprecise descriptions still surface the right documents.
  await beginStep(taskId, searchStep.id)
  const hits = await agenticSearch(task.request, {
    workspaceId: task.workspaceId,
    userId: task.userId,
    projectId: task.projectId,
    limit: 10,
  })
  await completeStep(searchStep.id, {
    tool: 'search_knowledge',
    query: task.request,
    found: hits.length,
    results: hits.map((h) => ({ title: h.title, itemId: h.itemId })),
  })
  await assertNotCancelled(taskId)

  // 2. Select relevant sources
  await beginStep(taskId, selectStep.id)
  const relevantIds =
    hits.length > 0
      ? await rerankWithLLM(
          task.request,
          hits.map((h) => ({ itemId: h.itemId, title: h.title, snippet: h.snippet }))
        )
      : new Set<string>()
  const selected = hits.filter((h) => relevantIds.has(h.itemId))
  await completeStep(selectStep.id, {
    tool: 'llm_rerank',
    kept: selected.map((s) => s.title),
  })
  await assertNotCancelled(taskId)

  // 3. Synthesize
  await beginStep(taskId, synthStep.id)
  const answer = await synthesizeGrounded(task.request, selected)
  await completeStep(synthStep.id, { tool: 'llm_reasoning', answer: answer.text })

  await recordUsage(task.workspaceId, 'agent', 'retrieval')
  await finishTask(
    taskId,
    {
      kind: 'retrieval',
      answer: answer.text,
      citations: answer.citations,
      workspaceFound: selected.length,
    },
    selected.length
      ? `Answered from ${selected.length} workspace source${selected.length === 1 ? '' : 's'}`
      : 'No matching workspace sources — answered from general knowledge (clearly labeled)'
  )
}

export interface Citation {
  itemId: string
  title: string
  snippet: string
  contentType: string
  section?: string | null
}

/** Message set for grounded synthesis — shared by the blocking pipeline and
 * the streaming ask endpoint so both produce identical prompts. */
export function buildGroundedMessages(
  question: string,
  hits: { itemId: string; title: string; snippet: string; contentType: string; section?: string | null }[],
  skillInstructions?: string
): { messages: { role: 'system' | 'user'; content: string }[]; hasSources: boolean } {
  const skillSuffix = skillInstructions ? `\n\n${skillInstructions}` : ''
  if (!hits.length) {
    return {
      hasSources: false,
      messages: [
        {
          role: 'system',
          content:
            'You are NOEMA. The user asked a question but their workspace contains no relevant sources. Answer from general knowledge if you reasonably can, and START the reply with this exact marker line: "[General knowledge — no workspace sources found]" then give a concise, useful answer. Do not invent sources or citations.' +
            skillSuffix,
        },
        { role: 'user', content: question },
      ],
    }
  }
  const context = hits
    .map(
      (h, i) =>
        `[${i + 1}] ${h.title} (${h.contentType}${h.section ? `, ${h.section}` : ''})\n${h.snippet}`
    )
    .join('\n\n---\n\n')
  return {
    hasSources: true,
    messages: [
      {
        role: 'system',
        content:
          'You are NOEMA, an agentic knowledge assistant. Answer the user question using ONLY the numbered workspace sources provided. Cite sources inline as [1], [2] after the claims they support. Requirements:\n' +
          '- Be clear, direct, and useful.\n' +
          '- If sources are insufficient for part of the question, say so plainly.\n' +
          '- If sources disagree, describe the disagreement.\n' +
          '- Distinguish facts stated in sources from your interpretation ("Based on…", "This suggests…").\n' +
          '- Never fabricate a citation number that was not provided.\n' +
          '- End with a short "Sources" line listing the numbers you used. Do not use markdown headers larger than ###.' +
          skillSuffix,
      },
      { role: 'user', content: `Workspace sources:\n\n${context}\n\nQuestion: ${question}` },
    ],
  }
}

/** Shared grounded synthesis used by retrieval + document workflows.
 * Optional skillInstructions appends an active skill preset's guidance. */
export async function synthesizeGrounded(
  question: string,
  hits: { itemId: string; title: string; snippet: string; contentType: string; section?: string | null }[],
  skillInstructions?: string
): Promise<{ text: string; citations: Citation[] }> {
  const built = buildGroundedMessages(question, hits, skillInstructions)
  const text = await chat({ thinking: true, messages: built.messages })
  const citations: Citation[] = hits.map((h) => ({
    itemId: h.itemId,
    title: h.title,
    snippet: h.snippet.slice(0, 420),
    contentType: h.contentType,
    section: h.section ?? null,
  }))
  return { text, citations }
}

// -- Research workflow ---------------------------------------------------------

async function runResearch(taskId: string) {
  const { task } = await loadCtx(taskId)
  const steps = await stepsFor(taskId)
  const [planStep, searchStep, readStep, synthStep, saveStep] = steps

  // The web-research connector can be disconnected in Integrations; when it
  // is, this workflow runs knowledge-only and the web steps are skipped.
  const webResearchRow = await db.integration.findFirst({
    where: { workspaceId: task.workspaceId, key: 'web-research' },
    select: { enabled: true },
  })
  const webOk = webResearchRow ? webResearchRow.enabled : true

  // 1. Plan research questions
  await beginStep(taskId, planStep.id)
  const plan = await chatJSON<{ questions: string[]; angle: string }>({
    messages: [
      {
        role: 'system',
        content:
          'You are a research planner. Break the user research request into 2-4 focused research questions and a one-line framing angle. Return JSON: {"questions": ["..."], "angle": "..."}',
      },
      { role: 'user', content: task.request },
    ],
  })
  const questions = (plan.questions ?? []).slice(0, 4)
  await completeStep(planStep.id, { tool: 'llm_reasoning', questions, angle: plan.angle })
  await assertNotCancelled(taskId)

  if (!webOk) {
    // Web research disconnected — skip both web steps, keep the task honest.
    await skipStep(searchStep.id, {
      tool: 'web_search',
      reason: 'Web research is disconnected in Integrations',
    })
    await skipStep(readStep.id, {
      tool: 'page_reader',
      reason: 'Web research is disconnected in Integrations',
    })
  }

  const allResults: { url: string; name: string; snippet: string; question: string }[] = []
  if (webOk) {
    // 2. Web search per question
    await beginStep(taskId, searchStep.id)
    for (const q of questions.length ? questions : [task.request]) {
      const results = await webSearch(q, 4)
      allResults.push(
        ...results.map((r) => ({ url: r.url, name: r.name, snippet: r.snippet, question: q }))
      )
    }
    await recordUsage(task.workspaceId, 'web_research', `queries:${questions.length}`)
    await completeStep(searchStep.id, {
      tool: 'web_search',
      queries: questions,
      results: allResults.map((r) => ({ title: r.name, url: r.url })),
    })
    await assertNotCancelled(taskId)

    // 3. Read top pages
    await beginStep(taskId, readStep.id)
  }
  const seen = new Set<string>()
  const pages: { title: string; url: string; text: string }[] = []
  if (webOk) {
    for (const r of allResults) {
      if (pages.length >= 4) break
      if (seen.has(r.url)) continue
      seen.add(r.url)
      const page = await readPage(r.url)
      if (page && page.text.length > 200) {
        pages.push({ title: page.title || r.name, url: page.url, text: page.text.slice(0, 5000) })
      }
    }
    await completeStep(readStep.id, {
      tool: 'page_reader',
      pages: pages.map((p) => ({ title: p.title, url: p.url })),
    })
    await assertNotCancelled(taskId)
  }

  // 4. Synthesize report (also blend workspace knowledge when present)
  await beginStep(taskId, synthStep.id)
  const workspaceHits = await searchKnowledge(task.request, {
    workspaceId: task.workspaceId,
    userId: task.userId,
    projectId: task.projectId,
    limit: 5,
  })
  const webSourcesBlock = webOk
    ? `Web sources:\n${pages.map((p, i) => `[S${i + 1}] ${p.title} (${p.url})\n${p.text.slice(0, 3500)}`).join('\n\n')}`
    : 'No web sources (web research is disconnected in Integrations; this report is built from workspace knowledge only).'
  const report = await chat({
    thinking: true,
    messages: [
      {
        role: 'system',
        content:
          'You are NOEMA, producing a structured research report. Use markdown with ## sections: Summary, Findings (with [S1], [S2]… citations to sources), Comparison With Existing Knowledge (only if workspace sources provided), Gaps & Open Questions, Recommended Next Steps. Be specific and evidence-based; label inference as inference; do not fabricate citations.',
      },
      {
        role: 'user',
        content:
          `Research request: ${task.request}\n\nFraming: ${plan.angle ?? ''}\n\n` +
          `${webSourcesBlock}\n\n` +
          (workspaceHits.length
            ? `Workspace knowledge (cite as [W1], [W2]…):\n${workspaceHits.map((h, i) => `[W${i + 1}] ${h.title}\n${h.snippet}`).join('\n\n')}`
            : 'No workspace knowledge matched this topic.'),
      },
    ],
  })
  const sources = [
    ...pages.map((p, i) => ({ label: `S${i + 1}`, title: p.title, url: p.url })),
    ...workspaceHits.map((h, i) => ({ label: `W${i + 1}`, title: h.title, itemId: h.itemId })),
  ]
  await completeStep(synthStep.id, {
    tool: 'llm_reasoning',
    reportLength: report.length,
    sources: sources.length,
  })
  await assertNotCancelled(taskId)

  // 5. Approval gate before saving
  const step = await getStep(taskId, saveStep.id)
  if (!step) {
    await finishTask(taskId, { kind: 'research', report, sources }, 'Research completed')
    return
  }
  const approval = await requestApproval(taskId, saveStep.id, 'save_knowledge', {
    what: 'Save the research report as a knowledge item in this workspace',
    title: `Research: ${task.request.slice(0, 80)}`,
    projectId: task.projectId,
    reportPreview: report.slice(0, 600),
    report,
    sources,
    workflow: 'research',
  })
  void approval
  // Execution resumes in approveTask() after user decision.
}

// -- Organization workflow ------------------------------------------------------

async function runOrganization(taskId: string) {
  const { task } = await loadCtx(taskId)
  const steps = await stepsFor(taskId)
  const [scanStep, analyzeStep, applyStep] = steps

  await beginStep(taskId, scanStep.id)
  const items = await db.knowledgeItem.findMany({
    where: {
      workspaceId: task.workspaceId,
      deletedAt: null,
      status: 'ready',
      ...(task.projectId ? { projectId: task.projectId } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: 15,
  })
  await completeStep(scanStep.id, {
    tool: 'load_knowledge',
    itemsScanned: items.length,
    items: items.map((i) => ({ id: i.id, title: i.title })),
  })
  await assertNotCancelled(taskId)

  await beginStep(taskId, analyzeStep.id)
  let suggestions: {
    itemId: string
    title: string
    suggestedTopics: string[]
    suggestedTags: string[]
    rationale: string
  }[] = []
  if (items.length) {
    suggestions = await chatJSON<typeof suggestions>({
      messages: [
        {
          role: 'system',
          content:
            'You are a knowledge organizer. For each item, suggest 2-4 topics and 1-3 tags, and a one-line rationale. Only suggest when it adds value. Return JSON: [{"itemId": "...", "title": "...", "suggestedTopics": ["..."], "suggestedTags": ["..."], "rationale": "..."}]',
        },
        {
          role: 'user',
          content: items
            .map(
              (i) =>
                `ID: ${i.id}\nTitle: ${i.title}\nCurrent topics: ${i.topics ?? 'none'}\nExcerpt: ${(i.extractedText ?? i.content ?? '').slice(0, 400)}`
            )
            .join('\n\n'),
        },
      ],
    })
  }
  await completeStep(analyzeStep.id, {
    tool: 'llm_reasoning',
    suggestions: suggestions.length,
  })
  await assertNotCancelled(taskId)

  if (!suggestions.length) {
    await db.agentStep.update({ where: { id: applyStep.id }, data: { status: 'skipped' } })
    await finishTask(
      taskId,
      { kind: 'organization', suggestions: [] },
      items.length
        ? 'No high-confidence organization suggestions were found for recent items'
        : 'No processed knowledge items to organize yet — add and process content first'
    )
    return
  }

  const approval = await requestApproval(taskId, applyStep.id, 'update_knowledge', {
    what: 'Apply suggested topics and tags to knowledge items (originals are preserved; metadata is editable)',
    changes: suggestions.slice(0, 12),
    workflow: 'organization',
  })
  void approval
}

// -- Document creation workflow ---------------------------------------------------

async function runDocument(taskId: string) {
  const { task } = await loadCtx(taskId)
  const steps = await stepsFor(taskId)
  const [searchStep, draftStep, saveStep] = steps

  await beginStep(taskId, searchStep.id)
  const hits = await searchKnowledge(task.request, {
    workspaceId: task.workspaceId,
    userId: task.userId,
    projectId: task.projectId,
    limit: 10,
  })
  await completeStep(searchStep.id, {
    tool: 'search_knowledge',
    found: hits.length,
    results: hits.map((h) => h.title),
  })
  await assertNotCancelled(taskId)

  await beginStep(taskId, draftStep.id)
  const doc = await chat({
    thinking: true,
    messages: [
      {
        role: 'system',
        content:
          'You are NOEMA, drafting a document grounded in workspace knowledge. Produce a polished markdown document: a # title, a short intro, ## sections, and a final "Sources" section listing the numbered sources used. Cite inline as [1], [2]. If workspace context is thin, note what additional input would improve the document. Never fabricate sources.',
      },
      {
        role: 'user',
        content:
          `Document request: ${task.request}\n\n` +
          (hits.length
            ? `Workspace sources:\n${hits.map((h, i) => `[${i + 1}] ${h.title} (${h.contentType})\n${h.snippet}`).join('\n\n')}`
            : 'No matching workspace sources — draft from the request itself and note the gap.'),
      },
    ],
  })
  await completeStep(draftStep.id, { tool: 'llm_reasoning', length: doc.length })
  await assertNotCancelled(taskId)

  const approval = await requestApproval(taskId, saveStep.id, 'save_document', {
    what: 'Create a new document in this workspace from the draft',
    title: (doc.match(/^#\s+(.+)$/m)?.[1] ?? task.request.slice(0, 80)).trim(),
    docType: 'brief',
    projectId: task.projectId,
    contentPreview: doc.slice(0, 600),
    content: doc,
    citations: hits.map((h) => ({ itemId: h.itemId, title: h.title, snippet: h.snippet.slice(0, 200), contentType: h.contentType })),
    workflow: 'document',
  })
  void approval
}

// -- Project intelligence workflow -------------------------------------------------

async function runProjectIntelligence(taskId: string) {
  const { task } = await loadCtx(taskId)
  const steps = await stepsFor(taskId)
  const [collectStep, synthStep, saveStep] = steps

  await beginStep(taskId, collectStep.id)
  if (!task.projectId) {
    await failStep(collectStep.id, 'No project selected — this workflow requires a project scope')
    await finishTask(
      taskId,
      { kind: 'project-intelligence', error: 'no-project' },
      'Cancelled: project intelligence requires selecting a project'
    )
    await db.agentTask.update({
      where: { id: taskId },
      data: { status: 'failed', error: 'This workflow requires a project scope' },
    })
    return
  }
  const project = await db.project.findUnique({ where: { id: task.projectId } })
  if (!project) {
    await db.agentTask.update({
      where: { id: taskId },
      data: { status: 'failed', error: 'Project not found' },
    })
    return
  }
  const [items, decisions, docs] = await Promise.all([
    db.knowledgeItem.findMany({
      where: { workspaceId: task.workspaceId, projectId: task.projectId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 20,
    }),
    db.decision.findMany({
      where: { workspaceId: task.workspaceId, projectId: task.projectId },
      orderBy: { createdAt: 'desc' },
      take: 15,
    }),
    db.document.findMany({
      where: { workspaceId: task.workspaceId, projectId: task.projectId, deletedAt: null },
      orderBy: { updatedAt: 'desc' },
      take: 10,
    }),
  ])
  await completeStep(collectStep.id, {
    tool: 'load_project',
    items: items.length,
    decisions: decisions.length,
    documents: docs.length,
  })
  await assertNotCancelled(taskId)

  await beginStep(taskId, synthStep.id)
  const summary = await chat({
    thinking: true,
    messages: [
      {
        role: 'system',
        content:
          'You are NOEMA, producing a project intelligence brief. Use markdown ## sections: Current State, Key Decisions, Recent Activity, Unresolved Questions & Risks, Recommended Focus. Ground statements in provided material; list gaps explicitly; do not invent facts.',
      },
      {
        role: 'user',
        content:
          `Project: ${project.name} — ${project.description ?? 'no description'} (status: ${project.status})\n\n` +
          `Knowledge items:\n${items.map((i) => `- ${i.title} (${i.contentType}, ${i.status}): ${(i.summary ?? i.extractedText ?? '').slice(0, 200)}`).join('\n') || 'none'}\n\n` +
          `Decisions:\n${decisions.map((d) => `- [${d.status}] ${d.title}: ${d.statement.slice(0, 160)}`).join('\n') || 'none'}\n\n` +
          `Documents:\n${docs.map((d) => `- ${d.title} (${d.docType})`).join('\n') || 'none'}`,
      },
    ],
  })
  await completeStep(synthStep.id, { tool: 'llm_reasoning', length: summary.length })
  await assertNotCancelled(taskId)

  const approval = await requestApproval(taskId, saveStep.id, 'save_knowledge', {
    what: `Save the project intelligence brief as a knowledge item in “${project.name}”`,
    title: `Project brief: ${project.name}`,
    projectId: task.projectId,
    reportPreview: summary.slice(0, 600),
    report: summary,
    workflow: 'project-intelligence',
  })
  void approval
}

// ---------------------------------------------------------------------------
// Approval resume
// ---------------------------------------------------------------------------

export async function approveTask(
  taskId: string,
  approvalId: string,
  decision: 'approved' | 'declined',
  userId: string
): Promise<void> {
  const task = await db.agentTask.findUnique({
    where: { id: taskId },
    include: { approvals: true, steps: true },
  })
  if (!task) throw new Error('Task not found')
  if (task.userId !== userId) throw new Error('Only the task owner can decide approvals')
  const approval = task.approvals.find((a) => a.id === approvalId)
  if (!approval || approval.status !== 'pending') throw new Error('Approval not pending')

  await db.agentApproval.update({
    where: { id: approvalId },
    data: { status: decision, decidedAt: new Date(), decidedById: userId },
  })
  await db.auditLog.create({
    data: {
      workspaceId: task.workspaceId,
      userId,
      action: `agent_approval_${decision}`,
      details: JSON.stringify({ taskId, approvalId, action: approval.action }),
    },
  })

  const details = JSON.parse(approval.details ?? '{}')
  const step = approval.stepId ? task.steps.find((s) => s.id === approval.stepId) : null

  if (decision === 'declined') {
    if (step) {
      await db.agentStep.update({
        where: { id: step.id },
        data: { status: 'skipped', completedAt: new Date(), output: JSON.stringify({ declined: true }) },
      })
    }
    await db.agentTask.update({
      where: { id: taskId },
      data: {
        status: 'completed',
        completedAt: new Date(),
        summary: 'Completed without saving — the save step was declined by you',
        result: JSON.stringify({ kind: task.workflow, declined: true }),
      },
    })
    return
  }

  // Approved → execute the consequential action.
  await db.agentTask.update({ where: { id: taskId }, data: { status: 'running' } })
  try {
    let createdRef: Record<string, unknown> = {}
    if (approval.action === 'save_document') {
      const doc = await db.document.create({
        data: {
          workspaceId: task.workspaceId,
          authorId: task.userId,
          title: details.title,
          content: details.content,
          docType: details.docType ?? 'other',
          projectId: details.projectId ?? null,
          source: 'agent',
        },
      })
      createdRef = { documentId: doc.id, title: doc.title }
      await logActivity(task.workspaceId, task.userId, 'document', 'document', doc.id, `Agent created document “${doc.title}”`)
    } else if (approval.action === 'save_knowledge') {
      const item = await db.knowledgeItem.create({
        data: {
          workspaceId: task.workspaceId,
          creatorId: task.userId,
          title: details.title ?? 'Agent output',
          contentType: 'agent-report',
          sourceType: 'agent',
          content: details.report,
          extractedText: details.report,
          status: 'ready',
          progress: 100,
          projectId: details.projectId ?? task.projectId ?? null,
          summary: `Created by NOEMA agent — ${(details.report ?? '').slice(0, 180)}`,
          topics: JSON.stringify(['agent', 'report']),
          contentHash: null,
        },
      })
      // Index chunks so the report is searchable immediately.
      const { chunkText } = await import('../ingest')
      const chunks = chunkText(details.report ?? '')
      if (chunks.length) {
        await db.knowledgeChunk.createMany({
          data: chunks.map((c, i) => ({ itemId: item.id, chunkIndex: i, text: c.text.slice(0, 6000), section: c.section })),
        })
      }
      createdRef = { knowledgeId: item.id, title: item.title }
      await logActivity(task.workspaceId, task.userId, 'capture', 'knowledge', item.id, `Agent saved research “${item.title}”`)
    } else if (approval.action === 'update_knowledge') {
      const changes = (details.changes ?? []) as {
        itemId: string
        suggestedTopics: string[]
        suggestedTags: string[]
      }[]
      let applied = 0
      for (const change of changes) {
        const item = await db.knowledgeItem.findFirst({
          where: { id: change.itemId, workspaceId: task.workspaceId, deletedAt: null },
        })
        if (!item) continue
        const existingTopics = JSON.parse(item.topics ?? '[]') as string[]
        const existingTags = JSON.parse(item.tags ?? '[]') as string[]
        await db.knowledgeItem.update({
          where: { id: item.id },
          data: {
            topics: JSON.stringify([...new Set([...existingTopics, ...change.suggestedTopics])].slice(0, 10)),
            tags: JSON.stringify([...new Set([...existingTags, ...change.suggestedTags])].slice(0, 10)),
          },
        })
        applied++
      }
      createdRef = { appliedItems: applied }
    }

    if (step) {
      await db.agentStep.update({
        where: { id: step.id },
        data: {
          status: 'completed',
          completedAt: new Date(),
          output: JSON.stringify({ approved: true, ...createdRef }),
        },
      })
    }

    const result = JSON.parse(task.result ?? '{}')
    const finalResult = { ...result, saved: createdRef }
    await db.agentTask.update({
      where: { id: taskId },
      data: {
        status: 'completed',
        completedAt: new Date(),
        result: JSON.stringify(finalResult),
        summary:
          approval.action === 'update_knowledge'
            ? `Applied organization suggestions (${(createdRef.appliedItems as number) ?? 0} items updated)`
            : approval.action === 'save_document'
              ? 'Document created and saved'
              : 'Report saved to knowledge',
      },
    })
    await notifyUser(task.userId, 'agent', 'Agent task completed', undefined, `#/app/agents/${taskId}`)
  } catch (err) {
    await db.agentTask.update({
      where: { id: taskId },
      data: {
        status: 'failed',
        error: err instanceof Error ? err.message : 'Approval execution failed',
        completedAt: new Date(),
      },
    })
  }
}

export async function cancelTask(taskId: string, userId: string): Promise<void> {
  const task = await db.agentTask.findUnique({ where: { id: taskId } })
  if (!task) throw new Error('Task not found')
  if (task.userId !== userId) throw new Error('Only the task owner can cancel')
  if (task.status === 'completed' || task.status === 'cancelled') return
  await db.agentTask.update({
    where: { id: taskId },
    data: { status: 'cancelled', completedAt: new Date() },
  })
  await db.agentStep.updateMany({
    where: { taskId, status: { in: ['pending', 'running', 'waiting_approval'] } },
    data: { status: 'skipped', completedAt: new Date() },
  })
  await db.agentApproval.updateMany({
    where: { taskId, status: 'pending' },
    data: { status: 'declined', decidedAt: new Date() },
  })
}
