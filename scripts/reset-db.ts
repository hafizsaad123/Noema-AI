// Full reset of Noema business data — removes every user account and all
// data attached to them (sessions, OTP codes, reset tokens, memberships,
// preferences), plus every workspace and its content (knowledge, documents,
// conversations, agents, projects …) and standalone records (notifications,
// graph edges, contact messages). Leaves the schema itself untouched.
// Run with: bun scripts/reset-db.ts
import { PrismaClient } from '@prisma/client'

const db = new PrismaClient()

async function wipe() {
  console.log('— Noema database reset —')

  // 1. Standalone tables (no FK cascade — must be deleted explicitly).
  const notification = await db.notification.deleteMany({})
  const contact = await db.contactMessage.deleteMany({})
  const edges = await db.graphEdge.deleteMany({})
  const relations = await db.knowledgeRelationship.deleteMany({})

  // 2. Identity: users cascade to sessions, OTP codes, reset tokens,
  //    memberships, preferences and invitations they sent.
  const users = await db.user.deleteMany({})

  // 3. Workspaces cascade to all content (knowledge, projects, conversations,
  //    messages, agents, documents, decisions, activity, skills, MCP,
  //    integrations, usage records, audit logs, remaining invitations).
  const workspaces = await db.workspace.deleteMany({})

  // 4. Stragglers (audit logs without a workspace, usage rows, etc.).
  await db.auditLog.deleteMany({})
  await db.usageRecord.deleteMany({})
  await db.session.deleteMany({})
  await db.emailOtp.deleteMany({})
  await db.passwordResetToken.deleteMany({})
  await db.userPreference.deleteMany({})
  await db.workspaceMember.deleteMany({})
  await db.invitation.deleteMany({})

  console.log(
    `deleted: ${users.count} users, ${workspaces.count} workspaces, ` +
      `${notification.count} notifications, ${contact.count} contact messages, ` +
      `${edges.count} graph edges, ${relations.count} knowledge relations`
  )

  // 5. Verify nothing is left.
  const counts = {
    users: await db.user.count(),
    sessions: await db.session.count(),
    otps: await db.emailOtp.count(),
    resetTokens: await db.passwordResetToken.count(),
    preferences: await db.userPreference.count(),
    memberships: await db.workspaceMember.count(),
    workspaces: await db.workspace.count(),
    invitations: await db.invitation.count(),
    notifications: await db.notification.count(),
    contactMessages: await db.contactMessage.count(),
    graphEdges: await db.graphEdge.count(),
    knowledgeRelations: await db.knowledgeRelationship.count(),
    auditLogs: await db.auditLog.count(),
    usageRecords: await db.usageRecord.count(),
  }
  const leftovers = Object.entries(counts).filter(([, n]) => n > 0)
  if (leftovers.length) {
    console.error('FAILED — rows still remain:', leftovers)
    process.exit(1)
  }
  console.log('OK — all tables are empty. Ready for fresh signups.')
}

wipe()
  .catch((err) => {
    console.error(err)
    process.exit(1)
  })
  .finally(() => db.$disconnect())
