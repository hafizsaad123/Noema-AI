// Documents import — multipart batch upload that converts common file types
// into markdown documents. Plain text formats are read directly; Office
// formats (.docx / .pptx / .xlsx) are unpacked with JSZip and reduced to
// markdown; PDFs are extracted best-effort through the AI vision contract.
// Per-file failures are reported individually so one bad file never sinks
// the rest of the batch.
import JSZip from 'jszip'

import { db } from '@/lib/db'
import { requireAuth, requireWorkspaceAccess } from '@/lib/noema/auth'
import { handle, fail, ok } from '@/lib/noema/api'
import { logActivity, normalizeText } from '@/lib/noema/ingest'
import { chat } from '@/lib/noema/ai'

const MAX_FILES = 10
const MAX_FILE_BYTES = 5 * 1024 * 1024 // 5 MB per file

const PDF_FALLBACK_ERROR =
  'PDF text extraction failed — try copying the text and pasting it into a new doc'

interface ImportFailure {
  name: string
  error: string
}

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
      typeof workspaceField === 'string' ? workspaceField : auth.activeWorkspaceId
    await requireWorkspaceAccess(workspaceId, auth.userId)

    const files = form
      .getAll('files')
      .filter((entry): entry is File => entry instanceof File)
    if (files.length === 0) return fail('No files were provided.')
    if (files.length > MAX_FILES) {
      return fail(`A maximum of ${MAX_FILES} files can be imported at once.`)
    }

    const imported: { id: string; title: string }[] = []
    const failed: ImportFailure[] = []

    for (const file of files) {
      const name = file.name || 'untitled'
      const title = titleFromFilename(name)
      try {
        if (file.size > MAX_FILE_BYTES) {
          failed.push({ name, error: 'File is larger than 5 MB.' })
          continue
        }
        const content = await extractFileContent(file)
        if (!content.trim()) {
          failed.push({ name, error: 'No text could be extracted from this file.' })
          continue
        }
        const doc = await db.document.create({
          data: {
            workspaceId,
            authorId: auth.userId,
            title,
            content,
            docType: 'other',
            source: 'import',
          },
        })
        await logActivity(
          workspaceId,
          auth.userId,
          'document',
          'document',
          doc.id,
          `Imported document “${title}”`
        )
        imported.push({ id: doc.id, title })
      } catch (err) {
        failed.push({
          name,
          error: err instanceof Error ? err.message : 'Import failed.',
        })
      }
    }

    return ok({ imported, failed })
  })
}

// ---------------------------------------------------------------------------
// Dispatch
// ---------------------------------------------------------------------------

async function extractFileContent(file: File): Promise<string> {
  const lower = file.name.toLowerCase()
  const dot = lower.lastIndexOf('.')
  const ext = dot >= 0 ? lower.slice(dot + 1) : ''

  switch (ext) {
    case 'md':
    case 'markdown':
    case 'txt':
      return normalizeText(await file.text())
    case 'csv':
      return csvToMarkdown(await file.text())
    case 'json':
      return jsonToMarkdown(await file.text())
    case 'docx':
      return extractDocx(await loadZip(file))
    case 'pptx':
      return extractPptx(await loadZip(file))
    case 'xlsx':
      return extractXlsx(await loadZip(file))
    case 'pdf':
      return extractPdf(file)
    default:
      throw new Error('Unsupported file type.')
  }
}

function titleFromFilename(name: string): string {
  const stem = name.replace(/\.[^.]+$/, '').trim()
  return (stem || name).slice(0, 120)
}

// ---------------------------------------------------------------------------
// Text formats
// ---------------------------------------------------------------------------

/** Minimal CSV parser that honors quoted fields (doubled quotes escape). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\n') {
      row.push(field)
      field = ''
      if (row.length > 1 || row[0]?.trim()) rows.push(row)
      row = []
    } else if (ch !== '\r') {
      field += ch
    }
  }
  if (field || row.length) {
    row.push(field)
    if (row.length > 1 || row[0]?.trim()) rows.push(row)
  }
  return rows
}

function csvToMarkdown(text: string): string {
  const rows = parseCsv(normalizeText(text)).map((r) => r.map((c) => c.trim()))
  if (rows.length === 0) throw new Error('No rows could be found in this CSV file.')
  return tableToMarkdown(rows)
}

function jsonToMarkdown(text: string): string {
  const raw = normalizeText(text)
  let body = raw
  try {
    body = JSON.stringify(JSON.parse(raw), null, 2)
  } catch {
    // Not valid JSON — keep the raw text; it still imports as a fenced block.
  }
  return '```json\n' + body + '\n```'
}

// ---------------------------------------------------------------------------
// Office formats (JSZip text extraction)
// ---------------------------------------------------------------------------

async function loadZip(file: File): Promise<JSZip> {
  return JSZip.loadAsync(await file.arrayBuffer())
}

function stripTags(xml: string): string {
  return xml.replace(/<[^>]+>/g, '')
}

function decodeXmlEntities(text: string): string {
  // &amp; last so entities are not double-decoded.
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

async function extractDocx(zip: JSZip): Promise<string> {
  const xml = await zip.file('word/document.xml')?.async('string')
  if (!xml) throw new Error('This .docx file has no readable document body.')
  const paragraphs = xml
    .split('</w:p>')
    .map((para) =>
      (para.match(/<w:t[^>]*>[\s\S]*?<\/w:t>/g) ?? [])
        .map((run) => decodeXmlEntities(stripTags(run)))
        .join('')
        .trim()
    )
    .filter((text) => text.length > 0)
  if (paragraphs.length === 0) {
    throw new Error('No text could be extracted from this .docx file.')
  }
  return paragraphs.join('\n\n')
}

async function extractPptx(zip: JSZip): Promise<string> {
  const slides = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .map((name) => ({
      name,
      num: Number.parseInt(name.match(/(\d+)\.xml$/)?.[1] ?? '0', 10),
    }))
    .sort((a, b) => a.num - b.num)

  if (slides.length === 0) {
    throw new Error('No text could be extracted from this .pptx file.')
  }

  const parts: string[] = []
  for (const slide of slides) {
    const xml = await zip.file(slide.name)?.async('string')
    if (!xml) continue
    const text = (xml.match(/<a:t[^>]*>[\s\S]*?<\/a:t>/g) ?? [])
      .map((t) => decodeXmlEntities(stripTags(t)))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (text) parts.push(`## Slide ${slide.num}\n\n${text}`)
  }
  if (parts.length === 0) {
    throw new Error('No text could be extracted from this .pptx file.')
  }
  return parts.join('\n\n')
}

async function extractXlsx(zip: JSZip): Promise<string> {
  // Shared strings — <t> values in document order, indexed by position.
  const sharedXml = await zip.file('xl/sharedStrings.xml')?.async('string')
  const shared = sharedXml
    ? (sharedXml.match(/<t[^>]*>[\s\S]*?<\/t>/g) ?? []).map((t) =>
        decodeXmlEntities(stripTags(t))
      )
    : []

  const sheetXml = await zip.file('xl/worksheets/sheet1.xml')?.async('string')
  if (!sheetXml) throw new Error('This .xlsx file has no readable first sheet.')

  const rows: string[][] = []
  const rowRe = /<row\b([^>]*)(?:\/>|>([\s\S]*?)<\/row>)/g
  let rowMatch: RegExpExecArray | null
  while ((rowMatch = rowRe.exec(sheetXml)) !== null) {
    const rowBody = rowMatch[2]
    if (!rowBody) continue // self-closing (empty) row
    const cells: string[] = []
    const cellRe = /<c\b([^>]*)(?:\/>|>([\s\S]*?)<\/c>)/g
    let cellMatch: RegExpExecArray | null
    while ((cellMatch = cellRe.exec(rowBody)) !== null) {
      const attrs = cellMatch[1] ?? ''
      const body = cellMatch[2] ?? ''
      const type = /t="([^"]*)"/.exec(attrs)?.[1] ?? ''
      if (type === 's') {
        const v = /<v[^>]*>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? ''
        const index = Number.parseInt(v, 10)
        cells.push(Number.isNaN(index) ? '' : shared[index] ?? '')
      } else if (type === 'inlineStr') {
        cells.push(decodeXmlEntities(stripTags(/<t[^>]*>[\s\S]*?<\/t>/.exec(body)?.[0] ?? '')))
      } else {
        cells.push(decodeXmlEntities(/<v[^>]*>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? ''))
      }
    }
    if (cells.length > 0) rows.push(cells)
  }
  if (rows.length === 0) {
    throw new Error('No rows could be extracted from this .xlsx file.')
  }
  return tableToMarkdown(rows)
}

// ---------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------

function tableToMarkdown(rows: string[][]): string {
  const clean = rows.map((row) => row.map((cell) => cell.replace(/\|/g, '\\|').trim()))
  const width = Math.max(...clean.map((row) => row.length))
  const pad = (row: string[]): string[] => {
    const out = row.slice()
    while (out.length < width) out.push('')
    return out
  }
  const line = (row: string[]): string => `| ${pad(row).join(' | ')} |`
  const [header, ...body] = clean
  return [
    line(header),
    `| ${Array.from({ length: width }, () => '---').join(' | ')} |`,
    ...body.map(line),
  ].join('\n')
}

// ---------------------------------------------------------------------------
// PDF (AI best-effort)
// ---------------------------------------------------------------------------

async function extractPdf(file: File): Promise<string> {
  try {
    const b64 = Buffer.from(await file.arrayBuffer()).toString('base64')
    const text = await chat({
      messages: [
        {
          role: 'user',
          // The SDK's vision contract accepts content parts; the chat helper
          // types content as string, so this narrows the file_url shape through.
          content: [
            {
              type: 'text',
              text: 'Extract the full text content of this PDF as clean markdown. Reply with the extracted text only.',
            },
            {
              type: 'file_url',
              file_url: { url: `data:application/pdf;base64,${b64}` },
            },
          ] as unknown as string,
        },
      ],
    })
    if (!text.trim()) throw new Error(PDF_FALLBACK_ERROR)
    return text
  } catch {
    throw new Error(PDF_FALLBACK_ERROR)
  }
}
