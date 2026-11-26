// Document export — client-side conversion of markdown document content into
// downloadable formats (markdown, plain text, HTML) plus a print/PDF path
// that renders the same HTML shell in a new window. Hand-rolled on purpose:
// the converters are deliberately small and dependency-free.
'use client'

import { toast } from 'sonner'

export type ExportFormat = 'md' | 'txt' | 'html' | 'print'

/** Filename-safe slug — lowercase, dashes, alphanumerics only. */
export function slugifyTitle(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  return slug || 'document'
}

/**
 * Export a document from its live editor state.
 * - md   → downloads the markdown as-is
 * - txt  → strips markdown syntax crudely and downloads plain text
 * - html → converts to a styled, self-contained HTML page and downloads it
 * - print→ opens the same HTML page in a new window and calls window.print()
 */
export function exportDocument(title: string, content: string, format: ExportFormat): void {
  const cleanTitle = title.trim() || 'Untitled document'
  const slug = slugifyTitle(cleanTitle)

  if (format === 'md') {
    downloadBlob(`${slug}.md`, new Blob([content], { type: 'text/markdown;charset=utf-8' }))
    toast('Exported as markdown')
    return
  }

  if (format === 'txt') {
    downloadBlob(
      `${slug}.txt`,
      new Blob([markdownToPlainText(content)], { type: 'text/plain;charset=utf-8' })
    )
    toast('Exported as plain text')
    return
  }

  const html = buildHtmlDocument(cleanTitle, content, format === 'print')

  if (format === 'html') {
    downloadBlob(`${slug}.html`, new Blob([html], { type: 'text/html;charset=utf-8' }))
    toast('Exported as HTML')
    return
  }

  // Print / PDF — needs a real window; popup blockers may refuse.
  const printWindow = window.open('', '_blank')
  if (!printWindow) {
    toast.error('Could not open the print window — check your popup blocker and try again.')
    return
  }
  printWindow.document.open()
  printWindow.document.write(html)
  printWindow.document.close()
}

// ---------------------------------------------------------------------------
// Internals
// ---------------------------------------------------------------------------

function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

/** Crude markdown → plain text (strip fences, headings, emphasis, links). */
function markdownToPlainText(markdown: string): string {
  return markdown
    .replace(/\r\n/g, '\n')
    .replace(/^```[^\n]*$/gm, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** Inline markdown → inline HTML (input must already be entity-escaped). */
function renderInline(escaped: string): string {
  return escaped
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g, '<img src="$2" alt="$1">')
    .replace(/\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
}

/** Small line-based markdown → HTML converter for export. */
function markdownToHtml(markdown: string, title: string): string {
  const lines = escapeHtml(markdown.replace(/\r\n/g, '\n')).split('\n')
  const out: string[] = []
  let paragraph: string[] = []
  let listTag: 'ul' | 'ol' | null = null
  let listItems: string[] = []
  let quoteLines: string[] = []
  let tableLines: string[] = []
  let codeLines: string[] = []
  let inCode = false

  const flushParagraph = () => {
    if (paragraph.length) {
      out.push(`<p>${renderInline(paragraph.join('<br>'))}</p>`)
      paragraph = []
    }
  }
  const flushList = () => {
    if (listTag && listItems.length) {
      const items = listItems.map((item) => `<li>${renderInline(item)}</li>`).join('')
      out.push(`<${listTag}>${items}</${listTag}>`)
    }
    listItems = []
    listTag = null
  }
  const flushQuote = () => {
    if (quoteLines.length) {
      out.push(`<blockquote>${renderInline(quoteLines.join('<br>'))}</blockquote>`)
      quoteLines = []
    }
  }
  const flushTable = () => {
    if (!tableLines.length) return
    // Split cells on unescaped pipes (\| stays inside a cell).
    const rows = tableLines
      .map((line) =>
        line
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .replace(/\\\|/g, '\u0000')
          .split('|')
          .map((cell) => cell.replace(/\u0000/g, '|').trim())
      )
    tableLines = []
    const hasSeparator = rows.length > 1 && rows[1].every((cell) => /^:?-{2,}:?$/.test(cell))
    const header = rows[0]
    const body = hasSeparator ? rows.slice(2) : rows.slice(1)
    const head =
      `<tr>${header.map((cell) => `<th>${renderInline(cell)}</th>`).join('')}</tr>`
    const bodyHtml = body
      .map((row) => `<tr>${row.map((cell) => `<td>${renderInline(cell)}</td>`).join('')}</tr>`)
      .join('')
    out.push(`<table><thead>${head}</thead><tbody>${bodyHtml}</tbody></table>`)
  }
  const flushBlocks = () => {
    flushParagraph()
    flushList()
    flushQuote()
    flushTable()
  }

  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      if (inCode) {
        out.push(`<pre><code>${codeLines.join('\n')}</code></pre>`)
        codeLines = []
        inCode = false
      } else {
        flushBlocks()
        inCode = true
      }
      continue
    }
    if (inCode) {
      codeLines.push(line)
      continue
    }

    const trimmed = line.trim()
    if (!trimmed) {
      flushBlocks()
      continue
    }

    const heading = /^(#{1,3})\s+(.*)$/.exec(trimmed)
    if (heading) {
      flushBlocks()
      const level = heading[1].length
      out.push(`<h${level}>${renderInline(heading[2].trim())}</h${level}>`)
      continue
    }

    if (/^(-{3,}|_{3,}|\*{3,})$/.test(trimmed)) {
      flushBlocks()
      out.push('<hr>')
      continue
    }

    // Blockquote markers were escaped to &gt; alongside the content.
    const quote = /^&gt;\s?(.*)$/.exec(trimmed)
    if (quote) {
      flushParagraph()
      flushList()
      flushTable()
      quoteLines.push(quote[1])
      continue
    }

    if (/^\|.*\|$/.test(trimmed)) {
      flushParagraph()
      flushList()
      flushQuote()
      tableLines.push(trimmed)
      continue
    }

    const ulItem = /^[-*]\s+(.*)$/.exec(trimmed)
    if (ulItem) {
      flushParagraph()
      flushQuote()
      if (listTag !== 'ul') flushList()
      listTag = 'ul'
      listItems.push(ulItem[1])
      continue
    }

    const olItem = /^\d+[.)]\s+(.*)$/.exec(trimmed)
    if (olItem) {
      flushParagraph()
      flushQuote()
      if (listTag !== 'ol') flushList()
      listTag = 'ol'
      listItems.push(olItem[1])
      continue
    }

    paragraph.push(trimmed)
  }
  flushBlocks()
  if (inCode && codeLines.length) {
    // Unterminated fence — emit whatever was collected.
    out.push(`<pre><code>${codeLines.join('\n')}</code></pre>`)
  }

  const body = out.join('\n')
  // Title as a page heading only when the content does not open with one.
  return /^\s*<h1>/.test(body) ? body : `<h1>${escapeHtml(title)}</h1>\n${body}`
}

/**
 * Self-contained, print-friendly HTML page. Colors reuse the product's
 * porcelain/ink/gold token values; links use brand gold (#B8860B).
 */
function buildHtmlDocument(title: string, markdown: string, forPrint: boolean): string {
  const printScript = forPrint
    ? '\n<script>window.addEventListener("load", function () { window.print(); });</script>'
    : ''
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  body {
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    max-width: 46rem;
    margin: 0 auto;
    padding: 3rem 1.5rem;
    background: #ffffff;
    color: #1b1913;
    font-size: 16px;
    line-height: 1.7;
  }
  h1, h2, h3 { line-height: 1.25; letter-spacing: -0.02em; margin: 2rem 0 0.75rem; }
  h1 { font-size: 1.9rem; }
  h2 { font-size: 1.45rem; }
  h3 { font-size: 1.2rem; }
  p { margin: 0.75rem 0; }
  a { color: #b8860b; text-decoration: none; border-bottom: 1px solid rgba(184, 134, 11, 0.35); }
  a:hover { border-bottom-color: #b8860b; }
  img { max-width: 100%; height: auto; }
  code {
    font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace;
    font-size: 0.875em;
    background: #f7f6f2;
    border: 1px solid #e8e4d9;
    border-radius: 5px;
    padding: 0.1em 0.35em;
  }
  pre {
    background: #f7f6f2;
    border: 1px solid #e8e4d9;
    border-radius: 10px;
    padding: 1rem 1.25rem;
    overflow-x: auto;
    margin: 1.25rem 0;
  }
  pre code { background: none; border: 0; padding: 0; font-size: 0.85rem; line-height: 1.6; }
  blockquote {
    margin: 1.25rem 0;
    padding: 0.25rem 1.25rem;
    border-left: 3px solid #b8860b;
    color: #77715f;
    background: #f7f6f2;
  }
  ul, ol { margin: 0.75rem 0; padding-left: 1.5rem; }
  li { margin: 0.3rem 0; }
  table { border-collapse: collapse; width: 100%; margin: 1.25rem 0; font-size: 0.95em; }
  th, td { border: 1px solid #e8e4d9; padding: 0.45rem 0.65rem; text-align: left; }
  th { background: #f7f6f2; }
  tbody tr:nth-child(even) { background: #faf9f5; }
  hr { border: 0; border-top: 1px solid #e8e4d9; margin: 2.5rem auto; max-width: 6rem; }
  @media print {
    body { max-width: none; padding: 0; font-size: 11pt; }
    a { color: inherit; border-bottom: none; }
    pre, blockquote, code { background: none; }
    h1, h2, h3 { break-after: avoid; }
    pre, blockquote { break-inside: avoid; }
  }
</style>
</head>
<body>
${markdownToHtml(markdown, title)}${printScript}
</body>
</html>`
}
