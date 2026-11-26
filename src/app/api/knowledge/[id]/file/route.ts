// Download the original stored file for an uploaded knowledge item.
// Authorization mirrors the item detail route: workspace membership +
// private-item visibility. Files are read through the storage layer
// (Supabase Storage in production, local disk in dev — see uploads.ts).
import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail } from '@/lib/noema/api'
import { readUpload } from '@/lib/noema/uploads'

interface Params {
  params: Promise<{ id: string }>
}

const SAFE_NAME = /[^a-zA-Z0-9._-]/g

export async function GET(_req: Request, { params }: Params) {
  return handle(async () => {
    const auth = await requireAuth()
    const { id } = await params

    const item = await db.knowledgeItem.findUnique({ where: { id } })
    if (!item || item.deletedAt) return fail('Knowledge item not found.', 404)

    const membership = await requireWorkspaceAccess(item.workspaceId, auth.userId).catch(() => null)
    if (!membership) return fail('You do not have access to this item.', 403)
    if (
      item.visibility === 'private' &&
      item.creatorId !== auth.userId &&
      !['owner', 'admin'].includes(membership.role)
    ) {
      return fail('This item is private.', 403)
    }

    if (!item.filePath || !item.fileName) {
      return fail('This item has no stored file.', 404)
    }

    // The storage layer enforces the uploads-root containment for local
    // paths; Supabase refs are server-generated object keys.
    const buffer = await readUpload(item.filePath)
    if (!buffer) return fail('The stored file could not be read.', 404)

    const safeName = item.fileName.replace(SAFE_NAME, '_')
    // Prefer the stored mime; derive from the extension when missing/generic.
    const ext = item.fileName.split('.').pop()?.toLowerCase() ?? ''
    const derived: Record<string, string> = {
      pdf: 'application/pdf',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      xls: 'application/vnd.ms-excel',
      pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      csv: 'text/csv',
      txt: 'text/plain',
      md: 'text/markdown',
    }
    const mime =
      item.mimeType && item.mimeType !== 'application/octet-stream'
        ? item.mimeType
        : (derived[ext] ?? 'application/octet-stream')
    return new Response(new Uint8Array(buffer), {
      headers: {
        'content-type': mime,
        'content-length': String(buffer.length),
        'content-disposition': `attachment; filename="${safeName}"`,
        'cache-control': 'private, no-store',
      },
    })
  })
}
