// Artifacts library — the Claude-style creative surface: an AI composer that
// builds pages, diagrams and components from a prompt, suggestion cards that
// prefill it, and a grid library of everything generated so far.
'use client'

import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { formatDistanceToNow } from 'date-fns'
import { toast } from 'sonner'
import { CopyPlus, Loader2, Plus, Sparkles, Star, Trash2, Zap } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { useRouter } from '@/app/router'
import { api, jsonBody, ApiError } from '@/lib/noema/client'
import { ErrorNote, SkeletonCard } from '@/components/noema/shared/states'
import { FadeIn, Stagger, StaggerItem } from '@/components/noema/shared/motion'
import { PageHeader } from '@/components/noema/shared/page'
import { NoemaMascot } from '@/components/noema/shared/logo'
import {
  ARTIFACT_KINDS,
  artifactKind,
  KIND_ICONS,
  kindLabel,
  type ArtifactDetailData,
  type ArtifactKind,
  type ArtifactSummary,
} from '@/components/noema/shared/artifact-ui'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

type ComposerKind = 'auto' | ArtifactKind

const KIND_OPTIONS: { value: ComposerKind; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  ...ARTIFACT_KINDS.map((k) => ({ value: k as ComposerKind, label: kindLabel(k) })),
]

interface Suggestion {
  title: string
  blurb: string
  kind: ArtifactKind
  prompt: string
  icon: LucideIcon
}

const SUGGESTIONS: Suggestion[] = [
  {
    title: 'Landing page (HTML)',
    blurb: 'A hero section with gold accents',
    kind: 'html',
    icon: KIND_ICONS.html,
    prompt:
      'A landing page for a premium productivity app: a sticky navigation bar, a hero section with a headline, subline and call-to-action, a three-feature grid and a footer. Warm porcelain background with gold accents.',
  },
  {
    title: 'Roadmap diagram (Mermaid)',
    blurb: 'A quarterly timeline with milestones',
    kind: 'mermaid',
    icon: KIND_ICONS.mermaid,
    prompt: 'A product roadmap diagram for the next four quarters with milestones, betas and the general availability release',
  },
  {
    title: 'Pricing card (React)',
    blurb: 'Three tiers with a highlighted plan',
    kind: 'react',
    icon: KIND_ICONS.react,
    prompt: 'A pricing card React component with three tiers, the middle tier highlighted as most popular, feature lists and a call-to-action button per tier',
  },
  {
    title: 'Meeting notes (Markdown)',
    blurb: 'Agenda, decisions and action items',
    kind: 'markdown',
    icon: KIND_ICONS.markdown,
    prompt: 'A meeting notes document with agenda, discussion summaries, decisions made and action items with owners',
  },
]

function timeAgo(iso: string): string {
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true })
  } catch {
    return ''
  }
}

export function ArtifactsView() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const composerRef = useRef<HTMLTextAreaElement | null>(null)

  const [prompt, setPrompt] = useState('')
  const [kind, setKind] = useState<ComposerKind>('auto')
  const [createOpen, setCreateOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<ArtifactSummary | null>(null)
  const [focusNonce, setFocusNonce] = useState(0)

  // Deep links: /app/artifacts?new=1 opens the blank-creation dialog and
  // ?ai=1 focuses the AI generate composer. Params are replaced away so
  // reload and back-button history stay clean.
  const wantsNew = router.query.get('new') === '1'
  const wantsAi = router.query.get('ai') === '1'
  const [seenNew, setSeenNew] = useState(false)
  const [seenAi, setSeenAi] = useState(false)
  if (wantsNew !== seenNew) {
    setSeenNew(wantsNew)
    if (wantsNew) setCreateOpen(true)
  }
  if (wantsAi !== seenAi) {
    setSeenAi(wantsAi)
    if (wantsAi) setFocusNonce((n) => n + 1)
  }

  useEffect(() => {
    if (router.query.get('new') === '1' || router.query.get('ai') === '1') {
      router.go('/app/artifacts', { replace: true })
    }
  }, [router])

  useEffect(() => {
    if (focusNonce > 0) composerRef.current?.focus()
  }, [focusNonce])

  const artifactsQuery = useQuery({
    queryKey: ['noema-artifacts'],
    queryFn: () => api<{ artifacts: ArtifactSummary[] }>('/api/artifacts'),
  })
  const artifacts = artifactsQuery.data?.artifacts ?? []

  const generateMutation = useMutation({
    mutationFn: (payload: { prompt: string; kind?: string }) =>
      api<{ id: string; kind: string }>('/api/artifacts/generate', jsonBody(payload)),
    onSuccess: (res) => {
      toast.success(`Noema AI built your ${res.kind} artifact`)
      setPrompt('')
      void queryClient.invalidateQueries({ queryKey: ['noema-artifacts'] })
      void queryClient.invalidateQueries({ queryKey: ['overview'] })
      router.go(`/app/artifacts/${res.id}`)
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Noema AI could not build this artifact.')
    },
  })

  const createMutation = useMutation({
    mutationFn: (payload: { title?: string; kind: string; content?: string }) =>
      api<{ id: string }>('/api/artifacts', jsonBody(payload)),
    onSuccess: (res) => {
      toast.success('Artifact created')
      setCreateOpen(false)
      void queryClient.invalidateQueries({ queryKey: ['noema-artifacts'] })
      router.go(`/app/artifacts/${res.id}`)
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not create the artifact.')
    },
  })

  const duplicateMutation = useMutation({
    mutationFn: async (artifact: ArtifactSummary) => {
      // The list only carries a 140-char preview — fetch the full content.
      const detail = await api<ArtifactDetailData>(`/api/artifacts/${artifact.id}`)
      return api<{ id: string }>('/api/artifacts', jsonBody({
        title: `${artifact.title} (copy)`,
        kind: detail.artifact.kind,
        description: detail.artifact.description ?? undefined,
        content: detail.artifact.content,
      }))
    },
    onSuccess: () => {
      toast.success('Artifact duplicated')
      void queryClient.invalidateQueries({ queryKey: ['noema-artifacts'] })
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not duplicate the artifact.')
    },
  })

  const pinMutation = useMutation({
    mutationFn: (target: { id: string; pinned: boolean }) =>
      api(`/api/artifacts/${target.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ pinned: target.pinned }),
      }),
    onMutate: async (target) => {
      await queryClient.cancelQueries({ queryKey: ['noema-artifacts'] })
      const prev = queryClient.getQueryData<{ artifacts: ArtifactSummary[] }>(['noema-artifacts'])
      if (prev) {
        queryClient.setQueryData(['noema-artifacts'], {
          artifacts: prev.artifacts.map((a) =>
            a.id === target.id ? { ...a, pinned: target.pinned } : a
          ),
        })
      }
      return { prev }
    },
    onError: (_err, _target, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(['noema-artifacts'], ctx.prev)
      toast.error('Could not pin the artifact.')
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['noema-artifacts'] })
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api(`/api/artifacts/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Artifact deleted')
      setDeleteTarget(null)
      void queryClient.invalidateQueries({ queryKey: ['noema-artifacts'] })
      void queryClient.invalidateQueries({ queryKey: ['overview'] })
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not delete the artifact.')
    },
  })

  const submitGenerate = () => {
    const trimmed = prompt.trim()
    if (!trimmed || generateMutation.isPending) return
    generateMutation.mutate({
      prompt: trimmed,
      ...(kind !== 'auto' ? { kind } : {}),
    })
  }

  const applySuggestion = (s: Suggestion) => {
    setPrompt(s.prompt)
    setKind(s.kind)
    composerRef.current?.focus()
  }

  const focusComposer = () => {
    composerRef.current?.focus()
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Artifacts"
        title="Create with Noema AI"
        description="Ask for a page, a diagram, a component — Noema AI builds it, you refine it live."
        actions={
          <button
            type="button"
            className="btn-3d-ink noema-press noema-ripple h-10 px-4 text-sm"
            onClick={() => setCreateOpen(true)}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New artifact
          </button>
        }
      />

      {/* AI generate composer — the gradient-border card */}
      <FadeIn delay={0.05} className="noema-heroline p-4 sm:p-5">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            submitGenerate()
          }}
        >
          <label htmlFor="artifact-composer" className="sr-only">
            Describe what to build
          </label>
          <textarea
            id="artifact-composer"
            ref={composerRef}
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault()
                submitGenerate()
              }
            }}
            placeholder="Describe what to build…"
            aria-label="Describe what to build"
            className="noema-scroll w-full resize-none bg-transparent text-[15px] leading-relaxed text-foreground outline-none placeholder:text-muted-foreground"
          />
          <div className="mt-3 flex flex-col gap-3 border-t border-border/70 pt-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="noema-seg flex-wrap" role="group" aria-label="Artifact kind">
              {KIND_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className="noema-seg-item noema-press"
                  data-active={kind === opt.value}
                  aria-pressed={kind === opt.value}
                  onClick={() => setKind(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              type="submit"
              className="btn-3d noema-press noema-ripple h-10 shrink-0 px-5 text-sm"
              disabled={generateMutation.isPending || !prompt.trim()}
            >
              {generateMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Zap className="h-4 w-4" aria-hidden="true" />
              )}
              {generateMutation.isPending ? (
                <span className="noema-shimmer">Conjuring…</span>
              ) : (
                'Generate'
              )}
            </button>
          </div>
        </form>
      </FadeIn>

      {/* Suggestions — prefill the composer */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {SUGGESTIONS.map((s) => (
          <button
            key={s.title}
            type="button"
            className="noema-suggest noema-press"
            onClick={() => applySuggestion(s)}
            aria-label={`Prefill the composer: ${s.title}`}
          >
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-muted-foreground"
              aria-hidden="true"
            >
              <s.icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-foreground">{s.title}</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                {s.blurb}
              </span>
            </span>
          </button>
        ))}
      </div>

      {/* Library */}
      {artifactsQuery.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      ) : artifactsQuery.isError ? (
        <ErrorNote
          message="Could not load artifacts."
          onRetry={() => void artifactsQuery.refetch()}
        />
      ) : artifacts.length === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-border bg-muted/40 px-6 py-16 text-center">
          <NoemaMascot size={64} />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-foreground">
              Ask Noema AI to build your first artifact
            </p>
            <p className="mx-auto max-w-sm text-sm leading-relaxed text-muted-foreground">
              Describe a page, diagram or component above — or pick one of the suggestions.
            </p>
          </div>
          <Button size="sm" className="noema-press" onClick={focusComposer}>
            <Sparkles className="h-4 w-4" aria-hidden="true" /> Describe an artifact
          </Button>
        </div>
      ) : (
        <Stagger className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" gap={0.06} y={10}>
          {artifacts.map((artifact) => (
            <StaggerItem key={artifact.id} className="flex">
              <ArtifactCard
                artifact={artifact}
                icon={KIND_ICONS[artifactKind(artifact.kind)]}
                onOpen={() => router.go(`/app/artifacts/${artifact.id}`)}
                onPin={() =>
                  pinMutation.mutate({ id: artifact.id, pinned: !artifact.pinned })
                }
                onDuplicate={() => duplicateMutation.mutate(artifact)}
                onDelete={() => setDeleteTarget(artifact)}
                duplicating={duplicateMutation.isPending && duplicateMutation.variables?.id === artifact.id}
              />
            </StaggerItem>
          ))}
        </Stagger>
      )}

      {/* Blank creation dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg">
          {createOpen && (
            <NewArtifactForm
              submitting={createMutation.isPending}
              onCancel={() => setCreateOpen(false)}
              onSubmit={(payload) => createMutation.mutate(payload)}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this artifact?</AlertDialogTitle>
            <AlertDialogDescription>
              “{deleteTarget?.title}” will be deleted from the workspace. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={deleteMutation.isPending}
              onClick={(e) => {
                e.preventDefault()
                if (deleteTarget) deleteMutation.mutate(deleteTarget.id)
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

// ---------------------------------------------------------------------------
// Card
// ---------------------------------------------------------------------------

function ArtifactCard({
  artifact,
  icon: Icon,
  onOpen,
  onPin,
  onDuplicate,
  onDelete,
  duplicating,
}: {
  artifact: ArtifactSummary
  icon: LucideIcon
  onOpen: () => void
  onPin: () => void
  onDuplicate: () => void
  onDelete: () => void
  duplicating: boolean
}) {
  const snippet = artifact.description ?? (artifact.preview || 'Empty artifact')

  return (
    <article className="noema-card group flex w-full flex-col gap-3 p-5">
      <div className="flex items-start justify-between gap-2">
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-muted-foreground transition-colors duration-200 group-hover:text-brand-text"
          aria-hidden="true"
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <button
          type="button"
          onClick={onPin}
          className="noema-press inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text"
          aria-pressed={artifact.pinned}
          aria-label={artifact.pinned ? `Unpin ${artifact.title}` : `Pin ${artifact.title}`}
        >
          <Star
            className={cn(
              'h-4 w-4',
              artifact.pinned ? 'fill-brand text-brand-text' : 'text-muted-foreground'
            )}
            aria-hidden="true"
          />
        </button>
      </div>

      <button
        type="button"
        onClick={onOpen}
        aria-label={`Open ${artifact.title}`}
        className="flex min-w-0 flex-1 flex-col items-start gap-1.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text"
      >
        <h3 className="w-full truncate text-sm font-semibold text-foreground transition-colors duration-150 group-hover:text-brand-text">
          {artifact.title}
        </h3>
        <p className="line-clamp-2 w-full text-xs leading-relaxed text-muted-foreground">
          {snippet}
        </p>
        <span className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
          <span className="noema-chip">{kindLabel(artifact.kind)}</span>
          <span className="noema-count">{timeAgo(artifact.updatedAt)}</span>
        </span>
      </button>

      <div className="flex items-center justify-end gap-1 border-t border-border/60 pt-2.5">
        <Button
          variant="ghost"
          size="icon"
          className="noema-press h-7 w-7 text-muted-foreground"
          onClick={onDuplicate}
          disabled={duplicating}
          aria-label={`Duplicate ${artifact.title}`}
          title="Duplicate"
        >
          {duplicating ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <CopyPlus className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="noema-press h-7 w-7 text-muted-foreground hover:text-destructive"
          onClick={onDelete}
          aria-label={`Delete ${artifact.title}`}
          title="Delete"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </div>
    </article>
  )
}

// ---------------------------------------------------------------------------
// Blank creation form
// ---------------------------------------------------------------------------

function NewArtifactForm({
  submitting,
  onCancel,
  onSubmit,
}: {
  submitting: boolean
  onCancel: () => void
  onSubmit: (payload: { title?: string; kind: string; content?: string }) => void
}) {
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState('markdown')
  const [content, setContent] = useState('')

  return (
    <>
      <DialogHeader>
        <DialogTitle>New artifact</DialogTitle>
        <DialogDescription>
          Start a blank artifact here — or close this and let Noema AI build it from a prompt.
        </DialogDescription>
      </DialogHeader>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (submitting) return
          onSubmit({
            ...(title.trim() ? { title: title.trim() } : {}),
            kind,
            ...(content.trim() ? { content } : {}),
          })
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="artifact-title">Title</Label>
          <Input
            id="artifact-title"
            className="noema-field"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Q3 launch page"
            autoFocus
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="artifact-kind">Kind</Label>
          <Select value={kind} onValueChange={setKind}>
            <SelectTrigger id="artifact-kind" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ARTIFACT_KINDS.map((k) => (
                <SelectItem key={k} value={k}>
                  {kindLabel(k)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="artifact-content">Starter content</Label>
          <Textarea
            id="artifact-content"
            className="noema-field min-h-24 font-mono text-[13px]"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Optional — markdown, HTML, JSX, mermaid or code. Leave blank to start clean."
            rows={5}
            spellCheck={false}
          />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <button type="submit" className="btn-3d-ink noema-press noema-ripple h-9 px-4 text-sm" disabled={submitting}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
            Create artifact
          </button>
        </DialogFooter>
      </form>
    </>
  )
}
