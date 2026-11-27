// AI action-item extraction — turn knowledge into executable tasks.
// Noema AI reads a knowledge item, document, or raw text and proposes a short,
// focused set of tasks which are saved with source='ai'.
import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { logActivity } from '@/lib/noema/ingest'
import { chatJSON } from '@/lib/noema/ai'

interface ProposedTask {
  title?: string
  description?: string
  priority?: string
  dueInDays?: number
}

export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const body = await readJSON<{
      workspaceId?: string
      sourceType?: 'knowledge' | 'document' | 'text'
      sourceId?: string
      text?: string
      projectId?: string | null
    }>(req)
    const workspaceId = body.workspaceId ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    // ------------------------------------------------------------------
    // Load source content
    // ------------------------------------------------------------------
    let content = ''
    let sourceType = body.sourceType ?? 'text'
    let sourceId: string | undefined
    let contextTitle = 'provided text'

    if (sourceType === 'knowledge' && body.sourceId) {
      const item = await db.knowledgeItem.findFirst({
        where: { id: body.sourceId, workspaceId, deletedAt: null },
        select: {
          id: true,
          title: true,
          extractedText: true,
          content: true,
          summary: true,
          projectId: true,
        },
      })
      if (!item) return fail('Knowledge item not found.', 404)
      content = (item.extractedText || item.content || item.summary || '').slice(0, 12_000)
      if (!content) return fail('This item has no readable text to analyze yet.')
      sourceId = item.id
      contextTitle = item.title
      if (!body.projectId && item.projectId) body.projectId = item.projectId
    } else if (sourceType === 'document' && body.sourceId) {
      const doc = await db.document.findFirst({
        where: { id: body.sourceId, workspaceId, deletedAt: null },
        select: { id: true, title: true, content: true, projectId: true },
      })
      if (!doc) return fail('Document not found.', 404)
      content = doc.content.slice(0, 12_000)
      if (!content.trim()) return fail('This document is empty.')
      sourceId = doc.id
      contextTitle = doc.title
      if (!body.projectId && doc.projectId) body.projectId = doc.projectId
    } else {
      sourceType = 'text'
      content = (body.text ?? '').slice(0, 12_000)
      if (content.trim().length < 20)
        return fail('Provide at least a sentence or two of text to analyze.')
    }

    // ------------------------------------------------------------------
    // Ask Noema AI for a focused set of action items
    // ------------------------------------------------------------------
    const proposals = await chatJSON<{ tasks?: ProposedTask[] }>({
      messages: [
        {
          role: 'system',
          content:
            'You extract concrete, executable action items from text. Return strict JSON: {"tasks": [{"title": string (<=120 chars, starts with a verb, imperative), "description": string (one short sentence of context, <=200 chars), "priority": "urgent"|"high"|"normal"|"low", "dueInDays": number (business-sensible deadline in days from now, omit if none)}]}. Rules: 3-6 tasks maximum; only genuinely actionable items (not topics or facts); never invent information that is not in the text; if there is truly nothing actionable, return an empty tasks array.',
        },
        {
          role: 'user',
          content: `Source: "${contextTitle}"\n\n${content}`,
        },
      ],
    })

    const valid = (proposals.tasks ?? []).filter(
      (t) => typeof t?.title === 'string' && t.title.trim().length > 2
    )
    if (valid.length === 0) {
      return ok({ tasks: [], message: 'No actionable items found in this content.' })
    }

    // ------------------------------------------------------------------
    // Persist the proposals as AI tasks (top of the todo column)
    // ------------------------------------------------------------------
    let projectId: string | null = null
    if (body.projectId) {
      const project = await db.project.findFirst({
        where: { id: body.projectId, workspaceId },
      })
      if (project) projectId = project.id
    }

    const minOrder = await db.task.findFirst({
      where: { workspaceId, status: 'todo', deletedAt: null },
      orderBy: { order: 'asc' },
      select: { order: true },
    })
    let nextOrder = (minOrder?.order ?? 0) - 1

    const created: {
      id: string
      title: string
      description: string | null
      status: string
      priority: string
      dueDate: Date | null
      assigneeId: string | null
      projectId: string | null
      source: string
      sourceType: string | null
      sourceId: string | null
      order: number
      completedAt: Date | null
      createdAt: Date
      updatedAt: Date
      createdById: string
      project: { id: string; name: string; color: string } | null
      assignee: { id: string; name: string | null; email: string; avatarColor: string } | null
    }[] = []
    for (const p of valid.slice(0, 6)) {
      const priority = ['urgent', 'high', 'normal', 'low'].includes(p.priority ?? '')
        ? p.priority!
        : 'normal'
      let dueDate: Date | null = null
      if (typeof p.dueInDays === 'number' && p.dueInDays >= 0 && p.dueInDays <= 365) {
        dueDate = new Date(Date.now() + p.dueInDays * 24 * 60 * 60 * 1000)
      }
      const task = await db.task.create({
        data: {
          workspaceId,
          title: p.title!.trim().slice(0, 300),
          description: (p.description ?? '').trim().slice(0, 400) || null,
          status: 'todo',
          priority,
          dueDate,
          projectId,
          source: 'ai',
          sourceType,
          sourceId: sourceId ?? null,
          order: nextOrder--,
          createdById: auth.userId,
        },
        select: {
          id: true,
          title: true,
          description: true,
          status: true,
          priority: true,
          dueDate: true,
          assigneeId: true,
          projectId: true,
          source: true,
          sourceType: true,
          sourceId: true,
          order: true,
          completedAt: true,
          createdAt: true,
          updatedAt: true,
          createdById: true,
          project: { select: { id: true, name: true, color: true } },
          assignee: { select: { id: true, name: true, email: true, avatarColor: true } },
        },
      })
      created.push(task)
    }

    await logActivity(
      workspaceId,
      auth.userId,
      'agent',
      'task',
      created[0]?.id ?? 'batch',
      `Noema AI extracted ${created.length} action item${created.length === 1 ? '' : 's'} from “${contextTitle.slice(0, 40)}”`
    )

    return ok({ tasks: created })
  })
}
