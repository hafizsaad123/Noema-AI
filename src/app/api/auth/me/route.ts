import { db } from '@/lib/db'
import { getAuth, refreshSessionCookie } from '@/lib/noema/auth'
import { handle, ok } from '@/lib/noema/api'
import { isEmailConfigured } from '@/lib/noema/mailer'

export async function GET() {
  return handle(async () => {
    const auth = await getAuth()
    if (!auth) return ok({ authenticated: false })

    // Sessions never expire — quietly re-issue the cookie with the full
    // 10-year horizon on every app load (upgrades old 30-day cookies too).
    await refreshSessionCookie()

    const [user, memberships] = await Promise.all([
      db.user.findUnique({
        where: { id: auth.userId },
        include: { preferences: true },
      }),
      db.workspaceMember.findMany({
        where: { userId: auth.userId },
        include: { workspace: { include: { _count: { select: { members: true } } } } },
        orderBy: { createdAt: 'asc' },
      }),
    ])
    if (!user) return ok({ authenticated: false })

    const workspaceIds = memberships.map((m) => m.workspaceId)
    const [unreadNotifications, activeTasks, processingItems, failedItems] = await Promise.all([
      db.notification.count({ where: { userId: user.id, read: false } }),
      db.agentTask.count({
        where: { workspaceId: auth.activeWorkspaceId, status: { in: ['queued', 'running', 'waiting_approval'] } },
      }),
      db.knowledgeItem.count({
        where: { workspaceId: auth.activeWorkspaceId, status: { in: ['pending', 'processing'] }, deletedAt: null },
      }),
      db.knowledgeItem.count({
        where: { workspaceId: auth.activeWorkspaceId, status: 'failed', deletedAt: null },
      }),
    ])

    return ok({
      authenticated: true,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        avatarColor: user.avatarColor,
        onboarded: user.onboarded,
        useCase: user.useCase,
        preferences: user.preferences
          ? {
              theme: user.preferences.theme,
              aiMemoryEnabled: user.preferences.aiMemoryEnabled,
              aiAccessMode: user.preferences.aiAccessMode,
              notifyProcessing: user.preferences.notifyProcessing,
              notifyAgents: user.preferences.notifyAgents,
              notifyTeam: user.preferences.notifyTeam,
              saveSearchHistory: user.preferences.saveSearchHistory,
            }
          : null,
      },
      workspaces: memberships.map((m) => ({
        id: m.workspace.id,
        name: m.workspace.name,
        type: m.workspace.type,
        role: m.role,
        memberCount: m.workspace._count.members,
      })),
      activeWorkspaceId: auth.activeWorkspaceId,
      badges: { unreadNotifications, activeTasks, processingItems, failedItems },
      emailConfigured: isEmailConfigured(),
    })
  })
}
