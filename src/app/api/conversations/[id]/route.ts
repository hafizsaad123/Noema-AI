import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { safeJSON } from '@/lib/noema/retrieval'

interface Params { params: Promise<{ id: string }> }

export async function GET(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const conversation = await db.conversation.findUnique({
      where: { id },
      include: { project: { select: { id: true, name: true, color: true } } },
    })
    if (!conversation) return fail('Conversation not found.', 404)
    if (conversation.userId !== auth.userId) return fail('You do not have access to this conversation.', 403)
    await requireWorkspaceAccess(conversation.workspaceId, auth.userId)

    const messages = await db.message.findMany({
      where: { conversationId: id },
      orderBy: { createdAt: 'asc' },
    })
    return ok({
      conversation: {
        id: conversation.id,
        title: conversation.title,
        projectId: conversation.projectId,
        project: conversation.project,
      },
      messages: messages.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        citations: safeJSON(m.citations) ?? [],
        grounded: m.grounded,
        feedback: m.feedback,
        action: safeJSON(m.actionData ?? undefined) ?? null,
        createdAt: m.createdAt,
      })),
    })
  })
}

export async function PATCH(req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const body = await readJSON<{ title?: string; archived?: boolean; projectId?: string | null }>(req)
    const conversation = await db.conversation.findUnique({ where: { id } })
    if (!conversation) return fail('Conversation not found.', 404)
    if (conversation.userId !== auth.userId) return fail('You do not have access to this conversation.', 403)

    const data: Record<string, unknown> = {}
    if (body.title?.trim()) data.title = body.title.trim().slice(0, 120)
    if (body.archived !== undefined) data.archivedAt = body.archived ? new Date() : null
    if (body.projectId !== undefined) data.projectId = body.projectId
    await db.conversation.update({ where: { id }, data })
    return ok({ ok: true })
  })
}

export async function DELETE(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const conversation = await db.conversation.findUnique({ where: { id } })
    if (!conversation) return fail('Conversation not found.', 404)
    if (conversation.userId !== auth.userId) return fail('You do not have access to this conversation.', 403)
    await db.conversation.delete({ where: { id } })
    return ok({ ok: true })
  })
}
