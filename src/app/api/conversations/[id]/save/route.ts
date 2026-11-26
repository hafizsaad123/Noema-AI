import { db } from '@/lib/db'
import { requireAuth } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { logActivity, startIngestion } from '@/lib/noema/ingest'

interface Params { params: Promise<{ id: string }> }

/** Save an assistant answer as a knowledge note. */
export async function POST(req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params
    const { messageId, projectId } = await readJSON<{ messageId?: string; projectId?: string | null }>(req)
    if (!messageId) return fail('messageId is required.')

    const message = await db.message.findUnique({
      where: { id: messageId },
      include: { conversation: true },
    })
    if (!message || message.role !== 'assistant') return fail('Answer not found.', 404)
    if (message.conversation.userId !== auth.userId) return fail('Access denied.', 403)

    const item = await db.knowledgeItem.create({
      data: {
        workspaceId: message.conversation.workspaceId,
        creatorId: auth.userId,
        title: `Answer: ${message.conversation.title}`.slice(0, 120),
        contentType: 'note',
        sourceType: 'agent',
        content: message.content,
        projectId: projectId ?? message.conversation.projectId,
        status: 'pending',
        summary: 'Saved from an Ask NOEMA conversation.',
      },
    })
    await logActivity(item.workspaceId, auth.userId, 'capture', 'knowledge', item.id, 'Saved an answer to knowledge')
    startIngestion(item.id)
    return ok({ id: item.id })
  })
}
