// Approve or decline a proposed Noema AI action from the conversation.
//
// POST { messageId, decision: 'approve' | 'decline' }
// - approve → executes the stored intent, rewrites the assistant message to
//   the executed description, and marks actionData.status = 'executed'.
// - decline → marks actionData.status = 'declined' and adjusts the message.
//
// Security: the message must belong to a conversation owned by the caller,
// the embedded intent must still be in the 'proposed' state, and the
// preference access mode must still allow actions.
import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON, rateLimit } from '@/lib/noema/api'
import { safeJSON } from '@/lib/noema/retrieval'
import {
  executeAction,
  describeExecutedAction,
  normalizeAccessMode,
  type ActionIntent,
} from '@/lib/noema/agent-actions'

export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    if (!rateLimit(`ask-action:${auth.userId}`, 30, 60_000)) {
      return fail('Too many requests — please wait a moment.', 429)
    }

    const body = await readJSON<{ messageId?: string; decision?: 'approve' | 'decline' }>(req)
    const messageId = body.messageId ?? ''
    const decision = body.decision
    if (!messageId || (decision !== 'approve' && decision !== 'decline')) {
      return fail('Invalid request.')
    }

    const message = await db.message.findUnique({
      where: { id: messageId },
      include: { conversation: true },
    })
    if (!message || message.role !== 'assistant' || !message.conversation) {
      return fail('Message not found.', 404)
    }
    if (message.conversation.userId !== auth.userId) {
      return fail('You do not have access to this conversation.', 403)
    }
    await requireWorkspaceAccess(message.conversation.workspaceId, auth.userId)

    const action = safeJSON<{
      status: 'proposed' | 'executed' | 'declined' | 'failed'
      intent: ActionIntent
    }>(message.actionData ?? undefined)
    if (!action || action.status !== 'proposed' || !action.intent) {
      return fail('This action is no longer pending approval.', 409)
    }

    if (decision === 'decline') {
      await db.message.update({
        where: { id: message.id },
        data: {
          content:
            'No problem — nothing was created. If you change your mind, just ask again and I\u2019ll prepare it fresh.',
          actionData: JSON.stringify({ ...action, status: 'declined' }),
        },
      })
      return ok({ ok: true, status: 'declined' })
    }

    // Approve — re-check that the user still allows actions.
    const prefs = await db.userPreference.findUnique({ where: { userId: auth.userId } })
    if (normalizeAccessMode(prefs?.aiAccessMode ?? 'permission') === 'none') {
      return fail('Agent actions are currently disabled in your settings.', 403)
    }

    const result = await executeAction({
      workspaceId: message.conversation.workspaceId,
      userId: auth.userId,
      intent: action.intent,
      fallbackText: '',
      projectId: message.conversation.projectId,
    })
    if (!result.ok) {
      // Keep the proposal pending so the user can retry after fixing the issue.
      return fail(result.error, 422)
    }

    await db.message.update({
      where: { id: message.id },
      data: {
        content: describeExecutedAction(result.action, 'permission'),
        actionData: JSON.stringify({ ...action, status: 'executed', result: result.action }),
      },
    })

    return ok({ ok: true, status: 'executed', result: result.action })
  })
}
