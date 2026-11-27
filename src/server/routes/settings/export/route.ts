import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle } from '@/lib/noema/api'

/** Full workspace data export (data ownership). */
export async function GET(req: Request) {
  const result = await handle(async () => {
    const auth = await requireAuth()
    const url = new URL(req.url)
    const workspaceId = url.searchParams.get('workspaceId') ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const [workspace, items, projects, decisions, conversations, documents, tasks] = await Promise.all([
      db.workspace.findUnique({ where: { id: workspaceId } }),
      db.knowledgeItem.findMany({ where: { workspaceId }, include: { chunks: { select: { text: true, section: true } } } }),
      db.project.findMany({ where: { workspaceId } }),
      db.decision.findMany({ where: { workspaceId } }),
      db.conversation.findMany({ where: { workspaceId, userId: auth.userId }, include: { messages: true } }),
      db.document.findMany({ where: { workspaceId } }),
      db.agentTask.findMany({ where: { workspaceId, userId: auth.userId }, include: { steps: true } }),
    ])

    const payload = {
      exportedAt: new Date().toISOString(),
      product: 'NOEMA',
      workspace: workspace ? { name: workspace.name, type: workspace.type, createdAt: workspace.createdAt } : null,
      knowledge: items.map((i) => ({
        title: i.title,
        contentType: i.contentType,
        sourceType: i.sourceType,
        originalUrl: i.originalUrl,
        content: i.content,
        extractedText: i.extractedText,
        summary: i.summary,
        topics: i.topics,
        tags: i.tags,
        visibility: i.visibility,
        status: i.status,
        createdAt: i.createdAt,
        chunks: i.chunks,
      })),
      projects,
      decisions,
      conversations,
      documents,
      agentTasks: tasks,
    }

    return new Response(JSON.stringify(payload, null, 2), {
      headers: {
        'content-type': 'application/json',
        'content-disposition': `attachment; filename="noema-export-${Date.now()}.json"`,
      },
    })
  })
  return result
}
