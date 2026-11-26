// NOEMA ingestion pipeline — asynchronous knowledge processing.
//
// Stages: extract → normalize → chunk → summarize/topics (LLM) → ready.
// Status and progress are persisted on the KnowledgeItem so the UI can show
// truthful processing state and offer retry on failure. Jobs are idempotent:
// re-running replaces chunks instead of duplicating them.
import { db } from '@/lib/db'
import { chatJSON, recordUsage, webSearch } from './ai'
import { hashContent } from './auth'
import { suggestConnections } from './graph'
import { extractDocument, isSupportedFile, TEXT_EXTENSIONS, IMAGE_EXTENSIONS, DOCUMENT_EXTENSIONS } from './extract'

const MAX_FILE_BYTES = 15 * 1024 * 1024 // 15 MB
const CHUNK_SIZE = 1400
const CHUNK_OVERLAP = 180

export function validateUpload(name: string, size: number): string | null {
  if (!isSupportedFile(name)) {
    return `Unsupported file type ".${name.split('.').pop() ?? ''}". Supported: PDF, DOCX, XLSX, PPTX, text, markdown, CSV, JSON, HTML, code files and images.`
  }
  if (size > MAX_FILE_BYTES) {
    return `File is too large (${(size / 1024 / 1024).toFixed(1)} MB). Maximum is 15 MB.`
  }
  return null
}

/** Fire-and-forget processing (status tracked in DB; retry available). */
export function startIngestion(itemId: string): void {
  void processItem(itemId).catch(async (err) => {
    await db.knowledgeItem
      .update({
        where: { id: itemId },
        data: {
          status: 'failed',
          processingError: err instanceof Error ? err.message : 'Processing failed',
        },
      })
      .catch(() => undefined)
  })
}

async function processItem(itemId: string): Promise<void> {
  const item = await db.knowledgeItem.findUnique({ where: { id: itemId } })
  if (!item || item.deletedAt) return
  if (item.status === 'processing' || item.status === 'ready') return

  await db.knowledgeItem.update({
    where: { id: itemId },
    data: { status: 'processing', progress: 10, processingError: null },
  })

  // 1. Extract ---------------------------------------------------------------
  let text = item.content ?? ''
  let extractionWarning: string | null = null

  if (item.sourceType === 'upload' && item.filePath && item.fileName) {
    // Read through the storage layer (Supabase Storage or local disk), then
    // extract from the raw bytes.
    const { readUpload } = await import('./uploads')
    const buffer = await readUpload(item.filePath)
    if (!buffer) throw new Error('The stored file could not be read back.')
    const result = await extractDocument(buffer, item.fileName)
    text = result.text
    extractionWarning = result.warning
  } else if (item.contentType === 'url' && item.originalUrl) {
    const { readPage, htmlToText } = await import('./ai')
    const page = await readPage(item.originalUrl)
    if (page && page.text.length > 80) {
      text = page.text
    } else {
      // Fallback: direct fetch
      try {
        const res = await fetch(item.originalUrl, {
          headers: { 'user-agent': 'Mozilla/5.0 (compatible; NOEMA/1.0)' },
          signal: AbortSignal.timeout(15000),
        })
        const html = await res.text()
        text = htmlToText(html)
      } catch {
        throw new Error('The page could not be fetched. Check the URL and try again.')
      }
    }
    if (!item.title || item.title === item.originalUrl) {
      const title = page?.title || text.split('\n')[0]?.slice(0, 120) || item.originalUrl
      await db.knowledgeItem.update({ where: { id: itemId }, data: { title } })
    }
  }

  text = (text ?? '').trim()
  if (text.length < 3) {
    throw new Error(
      extractionWarning ??
        'No readable text could be extracted from this item.'
    )
  }

  const contentHash = hashContent(text)
  await db.knowledgeItem.update({
    where: { id: itemId },
    data: {
      extractedText: text.slice(0, 400_000),
      contentHash,
      progress: 45,
    },
  })

  // Duplicate detection — same extracted content as another live item in
  // this workspace. The item is kept (originals are never deleted or
  // blocked) but flagged so the Inbox can surface it for review.
  const duplicate = await db.knowledgeItem.findFirst({
    where: {
      workspaceId: item.workspaceId,
      contentHash,
      deletedAt: null,
      id: { not: itemId },
    },
    orderBy: { createdAt: 'asc' },
    select: { id: true, title: true },
  })
  if (duplicate) {
    await db.knowledgeItem.update({
      where: { id: itemId },
      data: { duplicateOfId: duplicate.id },
    })
    await logActivity(
      item.workspaceId,
      null,
      'processing',
      'knowledge',
      item.id,
      `“${item.title}” looks like a duplicate of “${duplicate.title}”`,
      { duplicateOf: duplicate.id }
    )
  }

  // 2. Chunk -----------------------------------------------------------------
  const chunks = chunkText(text)
  await db.knowledgeChunk.deleteMany({ where: { itemId } })
  await db.knowledgeChunk.createMany({
    data: chunks.map((c, i) => ({
      itemId,
      chunkIndex: i,
      text: c.text.slice(0, 6000),
      section: c.section,
    })),
  })
  await db.knowledgeItem.update({ where: { id: itemId }, data: { progress: 65 } })

  // 3. Enrich (summary, topics, entities) -------------------------------------
  let summary: string | null = null
  let topics: string[] = []
  let entities: string[] = []
  try {
    const enriched = await chatJSON<{
      summary: string
      topics: string[]
      entities: string[]
    }>({
      messages: [
        {
          role: 'system',
          content:
            'You analyze knowledge items. Return JSON: {"summary": "2-3 sentence neutral summary", "topics": ["3-6 short topic labels"], "entities": ["named people, products, orgs mentioned"]} — keep labels concise.',
        },
        {
          role: 'user',
          content: `Title: ${item.title}\n\nContent:\n${text.slice(0, 6000)}`,
        },
      ],
    })
    summary = enriched.summary ?? null
    topics = (enriched.topics ?? []).slice(0, 8)
    entities = (enriched.entities ?? []).slice(0, 12)
  } catch {
    // Enrichment failure is not fatal — item can still be searched.
  }

  await db.knowledgeItem.update({
    where: { id: itemId },
    data: {
      summary,
      topics: JSON.stringify(topics),
      entities: JSON.stringify(entities),
      status: 'ready',
      progress: 100,
      processingError: extractionWarning,
    },
  })

  await recordUsage(item.workspaceId, 'ingest', `item:${itemId}`)
  await logActivity(item.workspaceId, item.creatorId, 'processing', 'knowledge', item.id, `Finished processing “${item.title}”`)

  // AI auto-connect pass — best-effort, never blocks or fails the pipeline.
  // Runs after enrichment so the engine sees the summary and topics.
  void suggestConnections(item.workspaceId, { focusId: item.id })
    .then((r) => {
      if (r.created.length > 0) {
        void logActivity(
          item.workspaceId,
          null,
          'agent',
          'graph',
          item.id,
          `Noema AI made ${r.created.length} new connection${r.created.length === 1 ? '' : 's'} for “${item.title}”`
        )
      }
    })
    .catch(() => undefined)
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

interface Chunk {
  text: string
  section: string | null
}

export function chunkText(text: string): Chunk[] {
  const paragraphs = text.split(/\n{2,}/)
  const chunks: Chunk[] = []
  let current = ''
  let currentSection: string | null = null

  const flush = () => {
    if (current.trim().length > 20) {
      chunks.push({ text: current.trim(), section: currentSection })
    }
    current = ''
  }

  for (const para of paragraphs) {
    const heading = para.match(/^#{1,4}\s+(.+)/) || (para.length < 80 && para.trim() === para.trim().toUpperCase() && para.trim() ? [para, para] : null)
    if (heading) {
      flush()
      currentSection = heading[1].trim().slice(0, 120)
      continue
    }
    if (current.length + para.length > CHUNK_SIZE) {
      flush()
      currentSection = currentSection ?? null
    }
    current += (current ? '\n\n' : '') + para
    while (current.length > CHUNK_SIZE + CHUNK_OVERLAP) {
      chunks.push({ text: current.slice(0, CHUNK_SIZE), section: currentSection })
      current = current.slice(CHUNK_SIZE - CHUNK_OVERLAP)
    }
  }
  flush()
  return chunks.length ? chunks : [{ text, section: null }]
}

export function normalizeText(raw: string): string {
  return raw.replace(/\r\n/g, '\n').replace(/\u0000/g, '').trim()
}

export async function logActivity(
  workspaceId: string,
  actorId: string | null,
  type: string,
  entityType: string,
  entityId: string,
  summary: string,
  metadata?: Record<string, unknown>
) {
  await db.activityEvent
    .create({
      data: {
        workspaceId,
        actorId,
        type,
        entityType,
        entityId,
        summary,
        metadata: metadata ? JSON.stringify(metadata) : null,
      },
    })
    .catch(() => undefined)
}

export async function notifyUser(
  userId: string,
  type: string,
  title: string,
  body?: string,
  link?: string
) {
  // Respect notification preferences.
  const prefs = await db.userPreference.findUnique({ where: { userId } })
  if (prefs) {
    if (type === 'processing' && !prefs.notifyProcessing) return
    if (type === 'agent' && !prefs.notifyAgents) return
    if (type === 'team' && !prefs.notifyTeam) return
  }
  await db.notification
    .create({ data: { userId, type, title, body, link } })
    .catch(() => undefined)
}

// Re-export extraction helpers for upload routes so every entry point shares
// one honest capability list.
export { TEXT_EXTENSIONS, IMAGE_EXTENSIONS, DOCUMENT_EXTENSIONS, isSupportedFile } from './extract'
