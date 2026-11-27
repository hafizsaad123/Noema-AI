// Knowledge file upload — multipart batch upload.
//
// Files are persisted through the storage layer (Supabase Storage in
// production, local disk in development — see src/lib/noema/uploads.ts),
// then queued for background ingestion (extraction, summary, topics) just
// like every other knowledge item.
//
// Per-file failures are reported individually so one bad file never sinks
// the rest of the batch.
import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess, hashContent } from '@/lib/noema/auth'
import { handle, fail, ok } from '@/lib/noema/api'
import { startIngestion, logActivity } from '@/lib/noema/ingest'
import { isSupportedFile, fileExtension, IMAGE_EXTENSIONS } from '@/lib/noema/extract'
import { saveUpload } from '@/lib/noema/uploads'

const MAX_FILES = 10
const MAX_FILE_BYTES = 15 * 1024 * 1024 // 15 MB per file

export async function POST(req: Request) {
  return handle(async () => {
    const auth = await requireAuth()

    let form: FormData
    try {
      form = await req.formData()
    } catch {
      return fail('Expected a multipart form upload.')
    }

    const workspaceField = form.get('workspaceId')
    const workspaceId =
      typeof workspaceField === 'string' && workspaceField
        ? workspaceField
        : auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const projectIdField = form.get('projectId')
    const projectId =
      typeof projectIdField === 'string' && projectIdField ? projectIdField : null

    const files = form.getAll('files').filter((entry): entry is File => entry instanceof File)
    if (files.length === 0) return fail('No files were provided.')
    if (files.length > MAX_FILES) {
      return fail(`A maximum of ${MAX_FILES} files can be uploaded at once.`)
    }

    const created: { id: string; title: string }[] = []
    const errors: { name: string; error: string }[] = []

    for (const file of files) {
      const name = file.name || 'untitled'
      try {
        if (file.size > MAX_FILE_BYTES) {
          errors.push({ name, error: 'File is larger than 15 MB.' })
          continue
        }
        if (!isSupportedFile(name)) {
          errors.push({
            name,
            error:
              'This file type is not supported. Use PDF, DOCX, XLSX, PPTX, images, or a text format.',
          })
          continue
        }

        const buffer = Buffer.from(await file.arrayBuffer())
        const stored = await saveUpload(name, buffer, file.type || undefined)

        const ext = fileExtension(name)
        const item = await db.knowledgeItem.create({
          data: {
            workspaceId,
            creatorId: auth.userId,
            title: name,
            contentType: IMAGE_EXTENSIONS.has(ext) ? 'image' : 'file',
            sourceType: 'upload',
            fileName: name,
            filePath: stored.ref,
            mimeType: file.type || 'application/octet-stream',
            projectId,
            tags: JSON.stringify([]),
            visibility: 'workspace',
            status: 'pending',
            contentHash: hashContent(buffer.toString('base64')),
          },
        })

        await logActivity(
          workspaceId,
          auth.userId,
          'capture',
          'knowledge',
          item.id,
          `Uploaded file "${name}"`
        )
        startIngestion(item.id)
        created.push({ id: item.id, title: item.title })
      } catch (err) {
        errors.push({
          name,
          error: err instanceof Error ? err.message : 'The file could not be uploaded.',
        })
      }
    }

    return ok({ created, errors })
  })
}
