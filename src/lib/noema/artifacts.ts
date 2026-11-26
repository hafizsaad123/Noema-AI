// NOEMA artifacts — kind registry + AI prompt helpers shared by the generate
// and refine routes. Server-side only; the client UI keeps its own kind
// metadata in components/noema/shared/artifact-ui.tsx.

export const ARTIFACT_KINDS = ['markdown', 'html', 'react', 'mermaid', 'code'] as const
export type ArtifactKind = (typeof ARTIFACT_KINDS)[number]

/** True when the value is one of the five supported artifact kinds. */
export function isValidArtifactKind(value: string | null | undefined): boolean {
  return (ARTIFACT_KINDS as readonly string[]).includes((value ?? '').toLowerCase())
}

/** Coerce an arbitrary string into a valid artifact kind (default markdown). */
export function asArtifactKind(value: string | null | undefined): ArtifactKind {
  const v = (value ?? '').toLowerCase()
  return (ARTIFACT_KINDS as readonly string[]).includes(v) ? (v as ArtifactKind) : 'markdown'
}

/** Strict per-kind system rules for generation. */
export const KIND_SYSTEM_PROMPTS: Record<ArtifactKind, string> = {
  html: 'Return ONE complete self-contained HTML document. No markdown fences, no commentary.',
  react:
    'Return ONE React function component code only (no imports of external libs beyond react; use inline styles or a <style> tag; export default not needed). No markdown fences.',
  markdown: 'Return a well-structured markdown document. No fences.',
  mermaid: 'Return ONE mermaid diagram definition (graph TD etc.) only, no fences, no commentary.',
  code: 'Return clean code only, no fences.',
}

/**
 * Defensive fence stripping — models occasionally wrap their output in a
 * ``` fence despite instructions. Only a fence that opens on the first line
 * (and closes on the last) is removed, so markdown artifacts that legitimately
 * contain balanced code blocks are never damaged.
 */
export function stripFences(raw: string): string {
  const text = raw.trim()
  const lines = text.split('\n')
  if (lines.length < 2) return text
  if (!/^```/.test(lines[0].trim())) return text
  lines.shift()
  if (lines.length && /^```/.test((lines[lines.length - 1] ?? '').trim())) lines.pop()
  return lines.join('\n').trim()
}

/** Title derived from the prompt: first 60 characters, whitespace collapsed, capitalized. */
export function deriveArtifactTitle(prompt: string): string {
  const cleaned = prompt.replace(/\s+/g, ' ').trim().slice(0, 60).trim()
  if (!cleaned) return 'Generated artifact'
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
}
