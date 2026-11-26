// NOEMA artifacts — shared client UI: kind metadata, sandboxed preview
// documents for html/react/mermaid, the live preview frame and the read-only
// code view. User content always renders on a white canvas inside iframes
// sandboxed with scripts but never same-origin access.
'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import { Braces, Check, Copy, FileText, Globe, RefreshCw, Terminal, WifiOff, Workflow } from 'lucide-react'

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'

// ---------------------------------------------------------------------------
// Kind registry
// ---------------------------------------------------------------------------

export const ARTIFACT_KINDS = ['markdown', 'html', 'react', 'mermaid', 'code'] as const
export type ArtifactKind = (typeof ARTIFACT_KINDS)[number]

interface KindMeta {
  label: string
  icon: LucideIcon
  tag: string // language chip label
  ext: string // download extension (without the dot)
  mime: string
}

const KIND_META: Record<ArtifactKind, KindMeta> = {
  markdown: { label: 'Markdown', icon: FileText, tag: 'md', ext: 'md', mime: 'text/markdown;charset=utf-8' },
  html: { label: 'HTML', icon: Globe, tag: 'html', ext: 'html', mime: 'text/html;charset=utf-8' },
  react: { label: 'React', icon: Braces, tag: 'jsx', ext: 'jsx', mime: 'text/jsx;charset=utf-8' },
  mermaid: { label: 'Mermaid', icon: Workflow, tag: 'mmd', ext: 'mmd', mime: 'text/plain;charset=utf-8' },
  code: { label: 'Code', icon: Terminal, tag: 'txt', ext: 'txt', mime: 'text/plain;charset=utf-8' },
}

export function artifactKind(value: string): ArtifactKind {
  return (ARTIFACT_KINDS as readonly string[]).includes(value) ? (value as ArtifactKind) : 'markdown'
}

export function kindLabel(kind: string): string {
  return KIND_META[artifactKind(kind)].label
}

export function kindIcon(kind: string): LucideIcon {
  return KIND_META[artifactKind(kind)].icon
}

export function kindTag(kind: string): string {
  return KIND_META[artifactKind(kind)].tag
}

export function kindExt(kind: string): string {
  return KIND_META[artifactKind(kind)].ext
}

export function kindMime(kind: string): string {
  return KIND_META[artifactKind(kind)].mime
}

/** Module-level icon per kind — always pass these as props (stable identity). */
export const KIND_ICONS: Record<ArtifactKind, LucideIcon> = {
  markdown: KIND_META.markdown.icon,
  html: KIND_META.html.icon,
  react: KIND_META.react.icon,
  mermaid: KIND_META.mermaid.icon,
  code: KIND_META.code.icon,
}

// ---------------------------------------------------------------------------
// API payload types
// ---------------------------------------------------------------------------

export interface ArtifactSummary {
  id: string
  title: string
  kind: string
  description: string | null
  pinned: boolean
  updatedAt: string
  preview: string
}

export interface ArtifactDetail {
  id: string
  title: string
  kind: string
  description: string | null
  content: string
  pinned: boolean
  updatedAt: string
}

export interface ArtifactDetailData {
  artifact: ArtifactDetail
}

// ---------------------------------------------------------------------------
// Sandboxed preview documents
// ---------------------------------------------------------------------------

/** JSON payload safe to embed inside a <script type="application/json"> tag. */
function jsonForScript(content: string): string {
  return JSON.stringify(content).replace(/</g, '\\u003c')
}

/**
 * HTML artifacts get a <base target="_blank"> so links open in a new tab
 * instead of navigating the sandboxed iframe, plus a tiny handshake script
 * that tells the parent the document is live.
 */
export function buildHtmlDoc(content: string): string {
  const ready = "<script>try{parent.postMessage('artifact-ready','*')}catch(e){}</script>"
  let doc = content
  if (/<head[^>]*>/i.test(doc)) {
    doc = doc.replace(/<head[^>]*>/i, (m) => `${m}<base target="_blank">`)
  } else if (/<html[^>]*>/i.test(doc)) {
    doc = doc.replace(/<html[^>]*>/i, (m) => `${m}<head><base target="_blank"></head>`)
  } else {
    doc = `<base target="_blank">\n${doc}`
  }
  if (/<\/body>/i.test(doc)) {
    doc = doc.replace(/<\/body>/i, (m) => `${ready}${m}`)
  } else {
    doc += ready
  }
  return doc
}

/**
 * React artifacts run in an iframe with React 18 UMD + Babel standalone from
 * the CDN. The bootstrap decodes the user code, strips import/export lines the
 * model may emit anyway, transforms it, picks the main component and mounts it.
 * Every failure path posts 'artifact-error' with a concrete message; a clean
 * mount posts 'artifact-ready'.
 */
export function buildReactDoc(content: string): string {
  const code = jsonForScript(content)
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<base target="_blank">
<style>
  html, body { margin: 0; background: #ffffff; }
  #root { min-height: 100vh; box-sizing: border-box; padding: 24px; font-family: Inter, system-ui, sans-serif; color: #1b1913; }
  #artifact-boot { position: fixed; inset: 0; z-index: 10; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; background: #ffffff; color: #77715f; font: 500 13px/1.4 Inter, system-ui, sans-serif; }
  #artifact-boot span { width: 22px; height: 22px; border-radius: 50%; border: 2px solid #e8e4d9; border-top-color: #b8860b; animation: artifact-spin 900ms linear infinite; }
  @keyframes artifact-spin { to { transform: rotate(360deg); } }
  #artifact-error { display: none; position: fixed; left: 0; right: 0; bottom: 0; z-index: 20; max-height: 45%; overflow: auto; padding: 12px 16px; background: #1b1913; color: #ffb4a8; font: 500 12px/1.5 ui-monospace, monospace; white-space: pre-wrap; }
</style>
</head>
<body>
<div id="root"></div>
<div id="artifact-boot"><span></span>Preparing preview…</div>
<div id="artifact-error" role="alert"></div>
<script type="application/json" id="artifact-user-code">${code}</script>
<script src="https://unpkg.com/react@18/umd/react.production.min.js" crossorigin></script>
<script src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js" crossorigin></script>
<script src="https://unpkg.com/@babel/standalone/babel.min.js" crossorigin></script>
<script>
(function () {
  'use strict';
  var boot = document.getElementById('artifact-boot');
  var errorBox = document.getElementById('artifact-error');
  function done() {
    if (boot && boot.parentNode) boot.parentNode.removeChild(boot);
    try { parent.postMessage('artifact-ready', '*'); } catch (e) {}
  }
  function fail(message) {
    errorBox.style.display = 'block';
    errorBox.textContent = message;
    if (boot && boot.parentNode) boot.parentNode.removeChild(boot);
    try { parent.postMessage({ type: 'artifact-error', message: message }, '*'); } catch (e) {}
  }
  window.addEventListener('error', function (e) { fail(String((e && e.message) || 'Script error')); });
  window.addEventListener('unhandledrejection', function (e) { fail(String((e && e.reason) || 'Unhandled promise rejection')); });

  function mount() {
    if (typeof window.Babel === 'undefined' || typeof window.React === 'undefined' || typeof window.ReactDOM === 'undefined') {
      fail('The preview could not load React and Babel from the network.');
      return;
    }
    var raw = '';
    try {
      raw = JSON.parse(document.getElementById('artifact-user-code').textContent || '""');
    } catch (e) {
      fail('The artifact code could not be decoded.');
      return;
    }
    // Defensively drop import/export lines the model may emit anyway.
    var kept = [];
    var lines = String(raw).split('\\n');
    for (var i = 0; i < lines.length; i++) {
      var t = lines[i].replace(/^\\s+/, '');
      if (t.indexOf('import ') === 0 || t === 'import') continue;
      if (t.indexOf('export default') === 0) t = t.slice(15);
      else if (t.indexOf('export ') === 0) t = t.slice(7);
      kept.push(t);
    }
    var src = kept.join('\\n');
    var out;
    try {
      out = window.Babel.transform(src, { presets: [['react', {}]], filename: 'artifact.jsx' });
    } catch (e) {
      fail('Babel could not compile the code: ' + String((e && e.message) || e));
      return;
    }
    // Find the component to mount: prefer conventional names, else the last
    // capitalized top-level declaration (the main component is usually last).
    var names = [];
    var re = /(?:^|\\n)\\s*(?:function|const|let|var|class)\\s+([A-Z][A-Za-z0-9_$]*)/g;
    var m;
    while ((m = re.exec(out.code)) !== null) names.push(m[1]);
    var prefer = ['App', 'Component', 'Main', 'Root', 'Page', 'Home'];
    var pick = null;
    for (var p = 0; p < prefer.length; p++) {
      if (names.indexOf(prefer[p]) > -1) { pick = prefer[p]; break; }
    }
    if (!pick && names.length) pick = names[names.length - 1];
    if (!pick) { fail('No React component was found in the artifact code.'); return; }
    var evaluate = 'return (function () {\\n' + out.code + '\\n;return (typeof ' + pick + ' !== "undefined") ? ' + pick + ' : null;\\n})();';
    var factory;
    try {
      factory = new Function('React', 'ReactDOM', 'useState', 'useEffect', 'useRef', 'useMemo', 'useCallback', 'useReducer', 'useContext', 'useLayoutEffect', 'useId', 'useTransition', 'Fragment', 'StrictMode', 'createContext', evaluate);
    } catch (e) {
      fail('The code could not be evaluated: ' + String((e && e.message) || e));
      return;
    }
    var R = window.React;
    var component = null;
    try {
      component = factory(R, window.ReactDOM, R.useState, R.useEffect, R.useRef, R.useMemo, R.useCallback, R.useReducer, R.useContext, R.useLayoutEffect, R.useId, R.useTransition, R.Fragment, R.StrictMode, R.createContext);
    } catch (e) {
      fail('The code threw while evaluating: ' + String((e && e.message) || e));
      return;
    }
    if (!component || (typeof component !== 'function' && typeof component !== 'object')) {
      fail('"' + pick + '" is not a React component.');
      return;
    }
    try {
      window.ReactDOM.createRoot(document.getElementById('root')).render(R.createElement(component));
      done();
    } catch (e) {
      fail('The component could not be rendered: ' + String((e && e.message) || e));
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();
</script>
</body>
</html>`
}

/**
 * Mermaid artifacts load mermaid@10 (ESM) from jsdelivr inside the sandbox
 * and render the definition. Syntax errors surface as 'artifact-error' with
 * the parser message; a CDN failure shows up as the network fallback note.
 */
export function buildMermaidDoc(content: string): string {
  const code = jsonForScript(content)
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<base target="_blank">
<style>
  html, body { margin: 0; background: #ffffff; }
  #artifact-diagram { padding: 24px; display: flex; justify-content: center; background: #ffffff; }
  #artifact-diagram svg { max-width: 100%; height: auto; }
  #artifact-boot { position: fixed; inset: 0; z-index: 10; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; background: #ffffff; color: #77715f; font: 500 13px/1.4 Inter, system-ui, sans-serif; }
  #artifact-boot span { width: 22px; height: 22px; border-radius: 50%; border: 2px solid #e8e4d9; border-top-color: #b8860b; animation: artifact-spin 900ms linear infinite; }
  @keyframes artifact-spin { to { transform: rotate(360deg); } }
</style>
</head>
<body>
<div id="artifact-diagram"></div>
<div id="artifact-boot"><span></span>Rendering diagram…</div>
<script type="application/json" id="artifact-src">${code}</script>
<script type="module">
  const boot = document.getElementById('artifact-boot');
  const diagram = document.getElementById('artifact-diagram');
  function done() {
    if (boot && boot.parentNode) boot.parentNode.removeChild(boot);
    try { parent.postMessage('artifact-ready', '*'); } catch (e) {}
  }
  try {
    const mermaid = (await import('https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.esm.min.mjs')).default;
    const src = JSON.parse(document.getElementById('artifact-src').textContent || '""');
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'default' });
    const { svg } = await mermaid.render('artifact-svg', String(src).trim());
    diagram.innerHTML = svg;
    done();
  } catch (err) {
    const message = String((err && err.message) || err);
    diagram.textContent = 'Diagram error: ' + message;
    if (boot && boot.parentNode) boot.parentNode.removeChild(boot);
    try { parent.postMessage({ type: 'artifact-error', message: 'Diagram error: ' + message }, '*'); } catch (e) {}
  }
</script>
</body>
</html>`
}

// ---------------------------------------------------------------------------
// Live preview frame
// ---------------------------------------------------------------------------

/**
 * Sandboxed iframe that renders html/react/mermaid artifacts and tracks the
 * 'artifact-ready' / 'artifact-error' handshake. When the document never
 * signals ready (CDN unreachable), a fallback note with a retry appears
 * after the per-kind budget: 3s for React + Babel, 4s for mermaid.
 */
export function ArtifactPreviewFrame({
  kind,
  content,
  className,
}: {
  kind: 'html' | 'react' | 'mermaid'
  content: string
  className?: string
}) {
  const frameRef = useRef<HTMLIFrameElement | null>(null)
  const [nonce, setNonce] = useState(0)
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [failure, setFailure] = useState<string | null>(null)

  const srcDoc = useMemo(() => {
    if (kind === 'html') return buildHtmlDoc(content)
    if (kind === 'react') return buildReactDoc(content)
    return buildMermaidDoc(content)
  }, [kind, content])

  // React + Babel need longer than mermaid; a static html document resolves
  // by itself, so its budget only hides the loading veil.
  const budgetMs = kind === 'react' ? 3000 : kind === 'mermaid' ? 4000 : 1200

  // Reset the handshake state whenever the document (or a retry) changes.
  // Adjusted during render — the same pattern NOEMA views use for deep links —
  // so the loading veil is in place before the iframe re-navigates.
  const docKey = `${nonce}:${srcDoc}`
  const [seenKey, setSeenKey] = useState<string | null>(null)
  if (docKey !== seenKey) {
    setSeenKey(docKey)
    setStatus('loading')
    setFailure(null)
  }

  useEffect(() => {
    let timer = 0
    const clear = () => {
      if (timer) {
        window.clearTimeout(timer)
        timer = 0
      }
    }
    const onMessage = (event: MessageEvent) => {
      // Only trust messages from this frame.
      if (frameRef.current && event.source !== frameRef.current.contentWindow) return
      const data: unknown = event.data
      const type =
        typeof data === 'string'
          ? data
          : data && typeof data === 'object' && 'type' in data
            ? String((data as { type?: unknown }).type)
            : ''
      if (type === 'artifact-ready') {
        clear()
        setStatus('ready')
      } else if (type === 'artifact-error') {
        clear()
        const message =
          data && typeof data === 'object' && 'message' in data
            ? String((data as { message?: unknown }).message)
            : 'The preview could not render this artifact.'
        setStatus('failed')
        setFailure(message)
      }
    }
    window.addEventListener('message', onMessage)
    timer = window.setTimeout(() => {
      if (kind === 'html') {
        // Static documents render even when the handshake script is blocked.
        setStatus((prev) => (prev === 'loading' ? 'ready' : prev))
        return
      }
      setStatus((prev) => (prev === 'loading' ? 'failed' : prev))
      setFailure((prev) => prev ?? 'Preview needs network access — React, Babel and Mermaid load from a CDN.')
    }, budgetMs)
    return () => {
      window.removeEventListener('message', onMessage)
      clear()
    }
  }, [docKey, kind, budgetMs])

  return (
    <div className={cn('noema-artifact-preview relative', className)}>
      <iframe
        key={nonce}
        ref={frameRef}
        title="Artifact preview"
        srcDoc={srcDoc}
        sandbox="allow-scripts"
      />
      {status === 'loading' && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-white text-center">
          <span
            className="h-6 w-6 animate-spin rounded-full border-2 border-border border-t-brand-deep"
            aria-hidden="true"
          />
          <p className="text-xs font-medium text-muted-foreground" role="status">
            Preparing preview…
          </p>
        </div>
      )}
      {status === 'failed' && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-white px-6 text-center">
          <WifiOff className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
          <p className="max-w-xs text-xs leading-relaxed text-muted-foreground" role="alert">
            {failure}
          </p>
          <Button variant="outline" size="sm" className="noema-press" onClick={() => setNonce((n) => n + 1)}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Try again
          </Button>
        </div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Read-only code view (code-kind preview)
// ---------------------------------------------------------------------------

/** Read-only code rendering: language chip, copy button, muted line-number gutter. */
export function ArtifactCodeView({
  content,
  tag,
  className,
}: {
  content: string
  tag: string
  className?: string
}) {
  const [copied, setCopied] = useState(false)
  const lines = useMemo(() => content.split('\n'), [content])
  // The gutter is purely visual — huge outputs skip it to stay snappy.
  const showGutter = lines.length > 0 && lines.length <= 2000

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(content)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      // Clipboard blocked — the detail header copy action reports the error.
    }
  }

  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      <div className="mb-2 flex shrink-0 items-center justify-between gap-2 px-0.5">
        <span className="noema-chip" data-tone="brand">
          {tag}
        </span>
        <button
          type="button"
          onClick={() => void copy()}
          aria-label="Copy code"
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-brand-text" aria-hidden="true" />
          ) : (
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
      </div>
      <div className="noema-codeblock min-h-0 flex-1">
        <div className="flex min-w-max">
          {showGutter && (
            <div
              aria-hidden="true"
              className="mr-3 shrink-0 select-none border-r border-border/70 pr-2.5 text-right font-mono text-[13px] leading-[1.65] text-muted-foreground/60"
            >
              {lines.map((_, i) => (
                <div key={i}>{i + 1}</div>
              ))}
            </div>
          )}
          <pre className="flex-1 font-mono text-[13px] leading-[1.65] text-foreground">{content}</pre>
        </div>
      </div>
    </div>
  )
}
