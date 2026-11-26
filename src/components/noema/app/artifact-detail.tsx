// Artifact detail — the Claude-artifact workspace: a split editor and live
// preview, debounced autosave (Cmd/Ctrl+S forces a save), pin/copy/download/
// delete actions, and an "ask Noema AI to refine" bar that returns the full
// updated artifact. Markdown renders inline; html/react/mermaid render in
// sandboxed iframes; code renders read-only with a line-number gutter.
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { formatDistanceToNow } from 'date-fns'
import { toast } from 'sonner'
import {
  ArrowLeft,
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  Loader2,
  Star,
  Trash2,
  Wand2,
} from 'lucide-react'

import { useRouter } from '@/app/router'
import { api, jsonBody, ApiError } from '@/lib/noema/client'
import { AnswerMarkdown } from '@/components/noema/shared/answer-markdown'
import { EmptyState, ErrorNote, SkeletonBlock } from '@/components/noema/shared/states'
import { FadeIn } from '@/components/noema/shared/motion'
import {
  ArtifactCodeView,
  ArtifactPreviewFrame,
  artifactKind,
  kindExt,
  kindLabel,
  kindMime,
  kindTag,
  type ArtifactDetailData,
} from '@/components/noema/shared/artifact-ui'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'

const SAVE_DEBOUNCE_MS = 900
// The line-number gutter is purely visual — huge sources skip it.
const GUTTER_LINE_LIMIT = 2000

function timeAgo(iso: string): string {
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true })
  } catch {
    return ''
  }
}

function slugify(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return slug || 'artifact'
}

type SaveState = 'clean' | 'pending' | 'saving' | 'saved'

export function ArtifactDetailView({ id: propId }: { id?: string }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const match = router.path.match(/^\/app\/artifacts\/([^/?#]+)/)
  const id = propId ?? match?.[1] ?? null

  const editorRef = useRef<HTMLTextAreaElement | null>(null)
  const gutterRef = useRef<HTMLDivElement | null>(null)
  const saveTimer = useRef<number | null>(null)

  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [originalContent, setOriginalContent] = useState('')
  const [syncedAt, setSyncedAt] = useState<string | null>(null)
  const [previewContent, setPreviewContent] = useState('')
  const [saveState, setSaveState] = useState<SaveState>('clean')
  const [tab, setTab] = useState<'preview' | 'code'>('preview')
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [instruction, setInstruction] = useState('')

  const detailQuery = useQuery({
    queryKey: ['noema-artifact', id],
    queryFn: () => api<ArtifactDetailData>(`/api/artifacts/${id}`),
    enabled: !!id,
  })
  const artifact = detailQuery.data?.artifact

  // Apply server state on load and after external changes — without
  // clobbering local edits (refine endpoint, another tab, re-fetches).
  if (
    artifact &&
    artifact.updatedAt !== syncedAt &&
    content === originalContent &&
    artifact.content !== content
  ) {
    setTitle(artifact.title)
    setContent(artifact.content)
    setOriginalContent(artifact.content)
    setPreviewContent(artifact.content)
    setSyncedAt(artifact.updatedAt)
  }

  // Save-chip state, adjusted during render (same pattern as the server sync
  // above): any local edit flips the chip to “pending” until the debounced
  // save lands.
  if ((saveState === 'clean' || saveState === 'saved') && content !== originalContent) {
    setSaveState('pending')
  }

  const patch = useCallback(
    async (payload: Record<string, unknown>): Promise<boolean> => {
      if (!id) return false
      try {
        await api(`/api/artifacts/${id}`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload),
        })
        void queryClient.invalidateQueries({ queryKey: ['noema-artifacts'] })
        return true
      } catch (err) {
        toast.error(err instanceof ApiError ? err.message : 'Could not save the artifact.')
        return false
      }
    },
    [id, queryClient]
  )

  // Flush any pending debounce and persist the current content now.
  const saveNow = useCallback(async () => {
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current)
      saveTimer.current = null
    }
    if (!id || content === originalContent) return
    setSaveState('saving')
    const snapshot = content
    const success = await patch({ content: snapshot })
    if (success) {
      setOriginalContent(snapshot)
      // Only refresh the preview on save — typing never thrashes the iframe.
      setPreviewContent(snapshot)
      setSaveState('saved')
    } else {
      setSaveState('pending')
    }
  }, [id, content, originalContent, patch])

  // Debounced autosave: every pause in typing persists after 900ms. The
  // effect only schedules the save — the “pending” chip is handled in render.
  useEffect(() => {
    if (content === originalContent) return
    saveTimer.current = window.setTimeout(() => void saveNow(), SAVE_DEBOUNCE_MS)
    return () => {
      if (saveTimer.current) {
        window.clearTimeout(saveTimer.current)
        saveTimer.current = null
      }
    }
  }, [content, originalContent, saveNow])

  // Cmd/Ctrl+S forces an immediate save.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        void saveNow()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [saveNow])

  const saveTitle = async () => {
    if (!artifact) return
    const next = title.trim()
    if (!next) {
      setTitle(artifact.title) // Never save an empty title — restore instead.
      return
    }
    if (next === artifact.title) return
    const success = await patch({ title: next })
    if (success) {
      toast.success('Title updated')
      void queryClient.invalidateQueries({ queryKey: ['noema-artifact', id] })
    }
  }

  const refineMutation = useMutation({
    mutationFn: async (text: string) => {
      // Flush pending edits first so Noema AI refines the latest content.
      await saveNow()
      return api<{ content: string }>(`/api/artifacts/${id}/refine`, jsonBody({ instruction: text }))
    },
    onSuccess: (res) => {
      setContent(res.content)
      setOriginalContent(res.content)
      setPreviewContent(res.content)
      setInstruction('')
      setSaveState('clean')
      void queryClient.invalidateQueries({ queryKey: ['noema-artifact', id] })
      void queryClient.invalidateQueries({ queryKey: ['noema-artifacts'] })
      toast.success('Artifact refined')
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Noema AI could not refine this artifact.')
    },
  })

  const pinMutation = useMutation({
    mutationFn: (pinned: boolean) =>
      api(`/api/artifacts/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ pinned }),
      }),
    onMutate: async (pinned) => {
      await queryClient.cancelQueries({ queryKey: ['noema-artifact', id] })
      const prev = queryClient.getQueryData<ArtifactDetailData>(['noema-artifact', id])
      if (prev) {
        queryClient.setQueryData(['noema-artifact', id], {
          artifact: { ...prev.artifact, pinned },
        })
      }
      return { prev }
    },
    onError: (_err, _pinned, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(['noema-artifact', id], ctx.prev)
      toast.error('Could not pin the artifact.')
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['noema-artifact', id] })
      void queryClient.invalidateQueries({ queryKey: ['noema-artifacts'] })
    },
  })

  const deleteMutation = useMutation({
    mutationFn: () => api(`/api/artifacts/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Artifact deleted')
      void queryClient.invalidateQueries({ queryKey: ['noema-artifacts'] })
      void queryClient.invalidateQueries({ queryKey: ['overview'] })
      router.go('/app/artifacts')
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not delete the artifact.')
    },
  })

  const copyContent = async () => {
    try {
      await navigator.clipboard.writeText(content)
      toast('Copied to clipboard')
    } catch {
      toast.error('Could not copy — your browser blocked clipboard access.')
    }
  }

  const download = () => {
    if (!artifact) return
    const blob = new Blob([content], { type: kindMime(artifact.kind) })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${slugify(title)}.${kindExt(artifact.kind)}`
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    URL.revokeObjectURL(url)
    toast('Artifact downloaded')
  }

  const lines = useMemo(() => content.split('\n'), [content])
  const lineCount = lines.length
  const showGutter = lineCount <= GUTTER_LINE_LIMIT
  const kind = artifact ? artifactKind(artifact.kind) : 'markdown'

  const syncGutter = () => {
    if (gutterRef.current && editorRef.current) {
      gutterRef.current.scrollTop = editorRef.current.scrollTop
    }
  }

  const onEditorKeyDown = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault()
      const el = e.currentTarget
      const start = el.selectionStart
      const end = el.selectionEnd
      const next = `${el.value.slice(0, start)}  ${el.value.slice(end)}`
      setContent(next)
      window.requestAnimationFrame(() => {
        el.selectionStart = start + 2
        el.selectionEnd = start + 2
      })
    }
  }

  if (!id) {
    return <ErrorNote message="No artifact specified." />
  }

  if (detailQuery.isLoading) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-8 w-56" />
        <div className="grid gap-4 lg:grid-cols-2">
          <SkeletonBlock className="h-[60vh] rounded-2xl" />
          <SkeletonBlock className="h-[60vh] rounded-2xl" />
        </div>
      </div>
    )
  }

  if (detailQuery.isError || !artifact) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" size="sm" onClick={() => router.go('/app/artifacts')} className="-ml-2 noema-link">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All artifacts
        </Button>
        <ErrorNote
          message={
            detailQuery.error instanceof ApiError
              ? detailQuery.error.message
              : 'Could not load this artifact.'
          }
          onRetry={() => void detailQuery.refetch()}
        />
      </div>
    )
  }

  const saveIndicator =
    saveState === 'pending' || saveState === 'saving' ? (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        {saveState === 'saving' ? (
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
        ) : (
          <span className="noema-dot noema-pulse" data-tone="warning" aria-hidden="true" />
        )}
        Saving…
      </span>
    ) : saveState === 'saved' ? (
      <span className="inline-flex items-center gap-1.5 text-xs text-brand-text">
        <Check className="h-3 w-3" aria-hidden="true" /> Saved
      </span>
    ) : null

  return (
    <div className="space-y-5">
      <FadeIn>
        <Button variant="ghost" size="sm" onClick={() => router.go('/app/artifacts')} className="-ml-2 w-fit noema-link">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All artifacts
        </Button>

        {/* Header: inline-edit title + meta + actions */}
        <div className="mt-3 space-y-2.5">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => void saveTitle()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                e.currentTarget.blur()
              }
            }}
            aria-label="Artifact title"
            placeholder="Untitled artifact"
            className="noema-display-sm h-auto w-full border-0 bg-transparent px-0 text-2xl tracking-[-0.03em] shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 sm:text-[1.9rem]"
          />
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-muted-foreground">
            <span className="noema-chip" data-tone="brand">
              {kindLabel(artifact.kind)}
            </span>
            {saveIndicator}
            <span className="noema-count">Updated {timeAgo(artifact.updatedAt)}</span>
            <div className="ml-auto flex items-center gap-0.5">
              <Button
                variant="ghost"
                size="icon"
                className="noema-press h-8 w-8"
                onClick={() => void copyContent()}
                aria-label="Copy artifact content"
                title="Copy content"
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="noema-press h-8 w-8"
                onClick={download}
                aria-label={`Download artifact as .${kindExt(artifact.kind)}`}
                title={`Download .${kindExt(artifact.kind)}`}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="noema-press h-8 w-8"
                onClick={() => pinMutation.mutate(!artifact.pinned)}
                aria-pressed={artifact.pinned}
                aria-label={artifact.pinned ? 'Unpin artifact' : 'Pin artifact'}
                title={artifact.pinned ? 'Unpin' : 'Pin'}
              >
                <Star
                  className={cn(
                    'h-4 w-4',
                    artifact.pinned ? 'fill-brand text-brand-text' : 'text-muted-foreground'
                  )}
                  aria-hidden="true"
                />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="noema-press h-8 w-8 text-muted-foreground hover:text-destructive"
                onClick={() => setDeleteOpen(true)}
                aria-label="Delete artifact"
                title="Delete"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </div>
      </FadeIn>

      {/* Mobile view tabs — desktop shows the split panes side by side */}
      <div className="noema-tabbar lg:hidden" role="tablist" aria-label="Artifact view">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'preview'}
          data-active={tab === 'preview'}
          className="noema-tab"
          onClick={() => setTab('preview')}
        >
          <Eye className="h-4 w-4" aria-hidden="true" /> Preview
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'code'}
          data-active={tab === 'code'}
          className="noema-tab"
          onClick={() => setTab('code')}
        >
          <Code2 className="h-4 w-4" aria-hidden="true" /> Code
        </button>
      </div>

      {/* Split: editor | live preview */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Editor */}
        <section
          aria-label="Artifact editor"
          className={cn(
            'h-[60vh] min-h-[380px] min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card',
            tab === 'code' ? 'flex' : 'hidden',
            'lg:flex'
          )}
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-3 py-1.5">
            <span className="noema-chip" data-tone="brand">
              {kindTag(artifact.kind)}
            </span>
            <span className="noema-count text-[11px] text-muted-foreground">
              {lineCount} {lineCount === 1 ? 'line' : 'lines'}
            </span>
          </div>
          <div className="flex min-h-0 flex-1">
            {showGutter && (
              <div
                ref={gutterRef}
                aria-hidden="true"
                className="w-11 shrink-0 overflow-hidden border-r border-border/70 bg-background/60 py-3 pr-2.5 text-right font-mono text-[13px] leading-[1.625] text-muted-foreground/60"
              >
                {lines.map((_, i) => (
                  <div key={i}>{i + 1}</div>
                ))}
              </div>
            )}
            <textarea
              ref={editorRef}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              onScroll={syncGutter}
              onKeyDown={onEditorKeyDown}
              disabled={refineMutation.isPending}
              aria-label="Artifact source"
              spellCheck={false}
              className="noema-scroll min-h-0 flex-1 resize-none border-0 bg-background/50 px-4 py-3 font-mono text-[13px] leading-[1.625] text-foreground outline-none placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-text disabled:opacity-60"
              placeholder="Write the artifact source…"
            />
          </div>
          {/* Ask Noema AI to refine */}
          <form
            className="shrink-0 border-t border-border p-2.5"
            onSubmit={(e) => {
              e.preventDefault()
              const text = instruction.trim()
              if (!text || refineMutation.isPending) return
              refineMutation.mutate(text)
            }}
          >
            <div className="flex items-center gap-2">
              <label htmlFor="artifact-refine" className="sr-only">
                Tell Noema AI what to change
              </label>
              <Input
                id="artifact-refine"
                className="noema-field h-9 min-w-0 flex-1"
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                placeholder="Tell Noema AI what to change…"
                disabled={refineMutation.isPending}
              />
              <button
                type="submit"
                className="btn-3d noema-press noema-ripple h-9 shrink-0 px-4 text-sm"
                disabled={refineMutation.isPending || !instruction.trim()}
              >
                {refineMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Wand2 className="h-4 w-4" aria-hidden="true" />
                )}
                <span className={refineMutation.isPending ? 'noema-shimmer' : undefined}>
                  {refineMutation.isPending ? 'Refining…' : 'Refine'}
                </span>
              </button>
            </div>
          </form>
        </section>

        {/* Live preview */}
        <section
          aria-label="Artifact preview"
          className={cn(
            'h-[60vh] min-h-[380px] min-w-0 flex-col',
            tab === 'preview' ? 'flex' : 'hidden',
            'lg:flex'
          )}
        >
          {kind === 'markdown' ? (
            previewContent.trim() ? (
              <FadeIn className="noema-topline noema-scroll min-h-0 flex-1 overflow-y-auto rounded-xl border bg-card p-5 sm:p-8">
                <AnswerMarkdown content={previewContent} citations={[]} />
              </FadeIn>
            ) : (
              <EmptyState
                title="Nothing to preview yet"
                description="Start writing in the editor — markdown is supported."
              />
            )
          ) : kind === 'code' ? (
            <ArtifactCodeView
              content={previewContent}
              tag={kindTag(artifact.kind)}
              className="min-h-0 flex-1"
            />
          ) : (
            <ArtifactPreviewFrame
              kind={kind}
              content={previewContent}
              className="min-h-0 flex-1"
            />
          )}
        </section>
      </div>

      {/* Delete confirmation */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this artifact?</AlertDialogTitle>
            <AlertDialogDescription>
              “{artifact.title}” will be deleted from the workspace. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={deleteMutation.isPending}
              onClick={(e) => {
                e.preventDefault()
                deleteMutation.mutate()
              }}
            >
              {deleteMutation.isPending ? 'Deleting…' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
