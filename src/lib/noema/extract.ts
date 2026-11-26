// NOEMA document extraction — format-aware text extraction for uploads.
//
// Supported formats (honest capability, actually wired):
//   • PDF        — pdf-parse (pdf.js based text extraction)
//   • DOCX       — mammoth (raw text)
//   • XLSX / XLS — SheetJS (every sheet rendered as CSV)
//   • PPTX       — JSZip + DrawingML <a:t> runs per slide
//   • Images     — vision OCR (glm-4.5v) via extractImageText
//   • Text family (txt, md, csv, json, code, …) — UTF-8 read
//
// Every extractor returns { text, warning } and never throws for
// format-level problems — an honest warning beats a fabricated success.
import type { Buffer } from 'node:buffer'

export const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'])

export const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'html', 'htm', 'xml', 'yml', 'yaml', 'log', 'rst',
  'ts', 'tsx', 'js', 'jsx', 'py', 'rb', 'go', 'rs', 'java', 'c', 'cpp', 'h', 'hpp',
  'cs', 'php', 'sql', 'sh', 'css', 'scss', 'vue', 'swift', 'kt',
])

// Binary office/PDF formats handled by real parsers.
export const DOCUMENT_EXTENSIONS = new Set(['pdf', 'docx', 'xlsx', 'xls', 'pptx'])

export function fileExtension(fileName: string): string {
  return fileName.split('.').pop()?.toLowerCase() ?? ''
}

export function isSupportedFile(fileName: string): boolean {
  const ext = fileExtension(fileName)
  return IMAGE_EXTENSIONS.has(ext) || TEXT_EXTENSIONS.has(ext) || DOCUMENT_EXTENSIONS.has(ext)
}

export interface ExtractionResult {
  text: string
  warning: string | null
}

/**
 * Extract text from stored file content, dispatching on the file extension.
 * Takes the raw bytes (read through the storage layer — Supabase Storage in
 * production, local disk in dev) so extraction works identically in every
 * deployment. Throws only for unexpected runtime failures — format problems
 * are returned as an empty text + warning so the pipeline can fail honestly.
 */
export async function extractDocument(data: Buffer, fileName: string): Promise<ExtractionResult> {
  const ext = fileExtension(fileName)

  if (IMAGE_EXTENSIONS.has(ext)) {
    return extractImageText(data, ext)
  }

  if (DOCUMENT_EXTENSIONS.has(ext)) {
    try {
      if (ext === 'pdf') return { text: normalize(await extractPdf(data)), warning: null }
      if (ext === 'docx') return { text: normalize(await extractDocx(data)), warning: null }
      if (ext === 'xlsx' || ext === 'xls') return { text: normalize(await extractSpreadsheet(data)), warning: null }
      if (ext === 'pptx') return { text: normalize(await extractPptx(data)), warning: null }
    } catch (err) {
      // Surface the underlying failure in server logs for observability,
      // while giving the user an honest, non-technical explanation.
      console.error('[noema-extract] document parse failed:', err)
      return {
        text: '',
        warning: `The .${ext} file could not be parsed — it may be corrupted or password-protected.`,
      }
    }
  }

  // Plain text family.
  return { text: normalize(data.toString('utf-8')), warning: null }
}

function normalize(raw: string): string {
  return raw.replace(/\r\n/g, '\n').replace(/\u0000/g, '').trim()
}

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------

async function extractPdf(buffer: Buffer): Promise<string> {
  const { PDFParse } = await import('pdf-parse')
  const parser = new PDFParse({ data: new Uint8Array(buffer) })
  try {
    const result = await parser.getText()
    return result.text
  } finally {
    await parser.destroy().catch(() => undefined)
  }
}

// ---------------------------------------------------------------------------
// DOCX
// ---------------------------------------------------------------------------

async function extractDocx(buffer: Buffer): Promise<string> {
  const mammoth = await import('mammoth')
  const result = await mammoth.extractRawText({ buffer })
  return result.value
}

// ---------------------------------------------------------------------------
// XLSX / XLS
// ---------------------------------------------------------------------------

async function extractSpreadsheet(buffer: Buffer): Promise<string> {
  const XLSX = await import('xlsx')
  const wb = XLSX.read(buffer, { type: 'buffer' })
  const parts: string[] = []
  for (const name of wb.SheetNames) {
    const sheet = wb.Sheets[name]
    if (!sheet) continue
    const csv = XLSX.utils.sheet_to_csv(sheet)
    if (csv.trim()) {
      parts.push(wb.SheetNames.length > 1 ? `## Sheet: ${name}\n\n${csv}` : csv)
    }
  }
  return parts.join('\n\n')
}

// ---------------------------------------------------------------------------
// PPTX — unzip + collect DrawingML text runs per slide
// ---------------------------------------------------------------------------

async function extractPptx(buffer: Buffer): Promise<string> {
  const { default: JSZip } = await import('jszip')
  const zip = await JSZip.loadAsync(buffer)
  const slideNames = Object.keys(zip.files)
    .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
    .sort((a, b) => {
      const na = parseInt(a.match(/slide(\d+)\.xml$/)![1], 10)
      const nb = parseInt(b.match(/slide(\d+)\.xml$/)![1], 10)
      return na - nb
    })
  const slides: string[] = []
  for (const name of slideNames) {
    const xml = await zip.files[name].async('string')
    const runs = [...xml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map((m) =>
      m[1]
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
    )
    if (runs.length) slides.push(runs.join('\n'))
  }
  return slides.join('\n\n')
}

// ---------------------------------------------------------------------------
// Images — vision OCR via the shared AI provider layer (server-side only)
// ---------------------------------------------------------------------------

const IMAGE_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
}

async function extractImageText(data: Buffer, ext: string): Promise<ExtractionResult> {
  const { visionText } = await import('./ai')
  const mime = IMAGE_MIME[ext] ?? 'image/png'
  const base64 = `data:${mime};base64,${data.toString('base64')}`
  const text = await visionText(
    'Extract ALL text visible in this image, preserving reading order. If there is no text, describe the image content in detail. Output only the extraction, no commentary.',
    base64
  )
  return {
    text: text ?? '',
    warning: text
      ? null
      : 'Visual extraction is unavailable in this deployment — set an AI provider key with vision support (see DEPLOY.md).',
  }
}
