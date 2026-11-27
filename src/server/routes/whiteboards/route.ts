// Whiteboards API — list + create. Scene graphs live in the `data` column as
// JSON strings ({objects:[...]}) built from starter templates or duplicates.
import { randomUUID } from 'crypto'

import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok, readJSON } from '@/lib/noema/api'
import { logActivity } from '@/lib/noema/ingest'
import { WB_STICKY_COLORS, type WbObject, type WbScene, type WbTemplateKey } from '@/components/noema/app/whiteboard-types'

const TEMPLATES = new Set<WbTemplateKey>(['org-chart', 'action-plan', 'journey'])

function sticky(x: number, y: number, text: string, color: string, w = 200, h = 180): WbObject {
  return { id: randomUUID(), type: 'sticky', x, y, w, h, text, color }
}

function shape(x: number, y: number, text: string, w = 200, h = 140): WbObject {
  return { id: randomUUID(), type: 'rect', x, y, w, h, text }
}

/** Starter scenes for new boards — small, warm and immediately editable. */
function templateScene(template?: string): WbScene {
  const key = template && TEMPLATES.has(template as WbTemplateKey) ? (template as WbTemplateKey) : null
  switch (key) {
    case 'org-chart':
      return {
        meta: { template: key },
        objects: [
          sticky(420, 60, 'CEO', WB_STICKY_COLORS[0]),
          shape(180, 320, 'Engineering'),
          shape(620, 320, 'Design'),
          sticky(180, 540, 'Team', WB_STICKY_COLORS[1]),
          sticky(620, 540, 'You', WB_STICKY_COLORS[2]),
        ],
      }
    case 'action-plan':
      return {
        meta: { template: key },
        objects: [
          sticky(160, 80, 'Goal', WB_STICKY_COLORS[0]),
          sticky(160, 320, 'Steps', WB_STICKY_COLORS[1]),
          sticky(160, 560, 'Done', WB_STICKY_COLORS[2]),
        ],
      }
    case 'journey':
      return {
        meta: { template: key },
        objects: [
          sticky(120, 220, 'Discover', WB_STICKY_COLORS[0]),
          sticky(420, 220, 'Try', WB_STICKY_COLORS[1]),
          sticky(720, 220, 'Adopt', WB_STICKY_COLORS[2]),
        ],
      }
    default:
      return {
        meta: { template: 'blank' },
        objects: [
          sticky(
            140,
            160,
            'Welcome to your whiteboard — double-click to add text, drag stickies from the toolbar.',
            WB_STICKY_COLORS[0],
            260,
            200
          ),
        ],
      }
  }
}

export async function GET(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const url = new URL(req.url)
    const workspaceId = url.searchParams.get('workspaceId') ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const whiteboards = await db.whiteboard.findMany({
      where: { workspaceId, deletedAt: null },
      orderBy: { updatedAt: 'desc' },
      take: 100,
      select: { id: true, title: true, createdAt: true, updatedAt: true },
    })
    return ok({
      whiteboards: whiteboards.map((w) => ({
        id: w.id,
        title: w.title,
        createdAt: w.createdAt,
        updatedAt: w.updatedAt,
      })),
    })
  })
}

export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()
    const body = await readJSON<{
      workspaceId?: string
      title?: string
      template?: string
      data?: string
    }>(req)
    const workspaceId = body.workspaceId ?? auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const title = ((body.title ?? 'Untitled board').trim() || 'Untitled board').slice(0, 120)

    let data: string
    if (typeof body.data === 'string' && body.data.trim()) {
      // Duplicate flow — the caller passes an already-serialized scene.
      try {
        const parsed: unknown = JSON.parse(body.data)
        const valid =
          Array.isArray(parsed) ||
          (parsed !== null && typeof parsed === 'object' && Array.isArray((parsed as { objects?: unknown }).objects))
        if (!valid) return fail('Invalid whiteboard data.')
        data = body.data
      } catch {
        return fail('Invalid whiteboard data.')
      }
    } else {
      data = JSON.stringify(templateScene(body.template))
    }

    const board = await db.whiteboard.create({
      data: { workspaceId, authorId: auth.userId, title, data },
    })
    await logActivity(workspaceId, auth.userId, 'document', 'whiteboard', board.id, `Created whiteboard “${title}”`)
    return ok({ id: board.id })
  })
}
