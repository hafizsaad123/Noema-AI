// Knowledge item detail — summary, content, metadata, related items, and actions.
'use client'

import { useRef, useState } from 'react'
import { useRouter } from '@/app/router'
import { useSessionStore } from '@/app/session-store'
import { api, apiDownload, jsonBody, ApiError } from '@/lib/noema/client'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ContentTypeIcon, StatusBadge, TYPE_LABELS } from '@/components/noema/shared/status'
import { ErrorNote, LoadingRows, SkeletonBlock, SkeletonText } from '@/components/noema/shared/states'
import { FadeIn, ScrollProgress } from '@/components/noema/shared/motion'
import type { KnowledgeListItem, ProjectSummary } from '@/components/noema/shared/types'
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
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'
import { formatDistanceToNow } from 'date-fns'
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  FolderKanban,
  ListChecks,
  Loader2,
  MessageSquareText,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { cn } from '@/lib/utils'

function timeAgo(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return formatDistanceToNow(d, { addSuffix: true })
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function slugify(s: string): string {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'noema-item'
  )
}

/** Reading progress — a hairline of gold tracking scroll through the item. */
function ReadingProgress() {
  const containerRef = useRef<HTMLElement | null>(null)
  return (
    <div
      ref={(el) => {
        // Climb to the scroll container (the app shell's <main>) that owns this view.
        let p: HTMLElement | null = el?.parentElement ?? null
        while (p && p.tagName !== 'MAIN') p = p.parentElement
        containerRef.current = p
      }}
      className="pointer-events-none sticky top-0 z-30 -mb-6 h-0"
      aria-hidden="true"
    >
      <ScrollProgress containerRef={containerRef} />
    </div>
  )
}

interface KnowledgeDetailData extends KnowledgeListItem {
  content: string | null
  extractedText: string | null
  entities: string[]
  fileSize: number | null
  mimeType: string | null
  chunkCount: number
  related: { id: string; title: string; contentType: string; summary: string | null }[]
  duplicateOf: { id: string; title: string; contentType: string } | null
  canEdit: boolean
  archived?: boolean
}

export function KnowledgeDetail() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const session = useSessionStore((s) => s.session)
  const workspaceId = session?.activeWorkspaceId ?? ''

  const id = router.path.startsWith('/app/knowledge/') ? router.path.slice('/app/knowledge/'.length) : ''

  const [editDetailsOpen, setEditDetailsOpen] = useState(false)
  const [moveOpen, setMoveOpen] = useState(false)
  const [editContentOpen, setEditContentOpen] = useState(false)
  const [trashOpen, setTrashOpen] = useState(false)

  const {
    data: item,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['knowledge', 'detail', id],
    queryFn: () =>
      api<KnowledgeDetailData>(
        `/api/knowledge/${encodeURIComponent(id)}${
          workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : ''
        }`
      ),
    enabled: id !== '',
    refetchInterval: (query) =>
      query.state.data?.status === 'pending' || query.state.data?.status === 'processing' ? 2500 : false,
  })

  const { data: projectsData } = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () =>
      api<{ projects: ProjectSummary[] }>(
        `/api/projects${workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : ''}`
      ),
    enabled: id !== '',
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['knowledge'] })
    void queryClient.invalidateQueries({ queryKey: ['overview'] })
  }

  const updateMutation = useMutation({
    mutationFn: async (vars: { patch: Record<string, unknown>; message: string }) => {
      await api(`/api/knowledge/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(vars.patch),
      })
    },
    onSuccess: (_res, vars) => {
      toast.success(vars.message)
      invalidate()
      void refetch()
    },
    onError: (err: Error) => toast.error(err.message || 'Could not save changes'),
  })

  const retryMutation = useMutation({
    mutationFn: () => api(`/api/knowledge/${encodeURIComponent(id)}/retry`, { method: 'POST', body: '{}' }),
    onSuccess: () => {
      toast.success('Retrying — processing started')
      void refetch()
    },
    onError: (err: Error) => toast.error(err.message || 'Could not retry processing'),
  })

  const archiveMutation = useMutation({
    mutationFn: (archived: boolean) =>
      api(`/api/knowledge/${encodeURIComponent(id)}/archive`, {
        method: 'POST',
        body: JSON.stringify({ archived }),
      }),
    onSuccess: (_res, archived) => {
      toast.success(archived ? 'Item unarchived' : 'Item archived')
      invalidate()
      void refetch()
    },
    onError: (err: Error) => toast.error(err.message || 'Could not update the item'),
  })

  const trashMutation = useMutation({
    mutationFn: () => api(`/api/knowledge/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Moved to trash — you can restore it later')
      invalidate()
      router.go('/app/knowledge')
    },
    onError: (err: Error) => toast.error(err.message || 'Could not move the item to trash'),
  })

  // v6 — AI action-item extraction: turn this item into executable tasks.
  const extractTasksMutation = useMutation({
    mutationFn: () =>
      api<{ tasks: { id: string }[] }>(
        '/api/tasks/extract',
        jsonBody({ sourceType: 'knowledge', sourceId: id })
      ),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['tasks'] })
      if (res.tasks.length === 0) {
        toast.message('No actionable items found in this item')
        return
      }
      toast.success(`${res.tasks.length} action items extracted`, {
        action: { label: 'View tasks', onClick: () => router.go('/app/tasks') },
      })
    },
    onError: (err: Error) => toast.error(err.message || 'Could not extract tasks'),
  })

  const exportMarkdown = () => {
    if (!item) return
    const body = item.extractedText || item.content || ''
    const md = `# ${item.title}\n\n${body}\n`
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${slugify(item.title)}.md`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
    toast.success('Exported as Markdown')
  }

  if (!id) {
    return (
      <ErrorNote
        message="This item could not be found."
        onRetry={() => router.go('/app/knowledge')}
      />
    )
  }

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="space-y-3">
          <SkeletonText className="h-4 w-16" />
          <SkeletonText className="h-8 w-2/3" />
          <SkeletonText className="h-4 w-1/2" />
        </div>
        <LoadingRows rows={3} />
      </div>
    )
  }

  if (isError || !item) {
    return (
      <div className="space-y-4">
        <ErrorNote
          message={
            error instanceof Error ? error.message : 'Could not load this knowledge item.'
          }
          onRetry={() => void refetch()}
        />
        <Button variant="outline" size="sm" onClick={() => router.go('/app/knowledge')}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to library
        </Button>
      </div>
    )
  }

  const isProcessing = item.status === 'pending' || item.status === 'processing'
  const isNote = item.contentType === 'note'
  const isFailed = item.status === 'failed'
  const visibilityLabel = item.visibility === 'private' ? 'Private' : 'Workspace'

  let hostname: string | null = null
  if (item.originalUrl) {
    try {
      hostname = new URL(item.originalUrl).host
    } catch {
      hostname = null
    }
  }

  return (
    <div className="relative space-y-6">
      <ReadingProgress />

      {/* Header */}
      <div className="space-y-3">
        <Button variant="ghost" size="sm" onClick={() => router.back()} aria-label="Go back" className="-ml-2 noema-link">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back
        </Button>
        <div className="noema-topline rounded-2xl border bg-card noema-shadow-soft p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent"
                  aria-hidden="true"
                >
                  <ContentTypeIcon type={item.contentType} className="h-5 w-5" />
                </span>
                <span className="noema-label">{TYPE_LABELS[item.contentType] ?? item.contentType}</span>
                <StatusBadge status={item.status} />
                {isProcessing && (
                  <div className="flex items-center gap-2">
                    <div
                      className="noema-progress w-28"
                      role="progressbar"
                      aria-valuenow={item.progress}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`Processing, ${item.progress}%`}
                    >
                      <div className="noema-progress-bar" style={{ width: `${item.progress}%` }} />
                    </div>
                    <span className="noema-count text-xs text-muted-foreground">{item.progress}%</span>
                  </div>
                )}
              </div>
              <h1 className="noema-display-sm break-words text-xl text-foreground sm:text-2xl">{item.title}</h1>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-muted-foreground">
                <span className="noema-count">Added {timeAgo(item.createdAt)}</span>
                <span aria-hidden="true">·</span>
                {item.originalUrl ? (
                  <a
                    href={item.originalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="noema-link inline-flex max-w-[260px] items-center gap-1 truncate text-brand-text"
                  >
                    {hostname ?? item.originalUrl}
                    <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                  </a>
                ) : item.fileName ? (
                  <span className="truncate">
                    {item.fileName}
                    {item.fileSize ? ` · ${formatFileSize(item.fileSize)}` : ''}
                  </span>
                ) : (
                  <span>Added manually</span>
                )}
                {item.project && (
                  <>
                    <span aria-hidden="true">·</span>
                    <a
                      href={`#/app/projects/${item.project.id}`}
                      className="inline-flex items-center gap-1.5 rounded-full bg-accent px-2.5 py-1 font-medium transition-colors hover:text-foreground"
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: item.project.color }}
                        aria-hidden="true"
                      />
                      {item.project.name}
                    </a>
                  </>
                )}
                <span className="noema-chip">{visibilityLabel}</span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="noema-press"
                onClick={() => extractTasksMutation.mutate()}
                disabled={extractTasksMutation.isPending}
                aria-label="Extract tasks"
              >
                {extractTasksMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ListChecks className="h-4 w-4" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">Extract tasks</span>
              </Button>
              <Button variant="outline" size="sm" className="noema-press" onClick={() => router.go(`/app/ask?item=${item.id}`)}>
                <MessageSquareText className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Ask about this</span>
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="icon" className="noema-press" aria-label="More actions">
                    <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuItem onClick={() => router.go(`/app/ask?item=${item.id}`)}>
                    <MessageSquareText className="h-4 w-4" aria-hidden="true" />
                    Ask about this
                  </DropdownMenuItem>
                  {item.canEdit && (
                    <DropdownMenuItem onClick={() => setEditDetailsOpen(true)}>
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                      Edit details
                    </DropdownMenuItem>
                  )}
                  {item.canEdit && (
                    <DropdownMenuItem onClick={() => setMoveOpen(true)}>
                      <FolderKanban className="h-4 w-4" aria-hidden="true" />
                      Move to project
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onClick={exportMarkdown}>
                    <Download className="h-4 w-4" aria-hidden="true" />
                    Export as Markdown
                  </DropdownMenuItem>
                  {item.sourceType === 'upload' && item.fileName && (
                    <DropdownMenuItem
                      onClick={() =>
                        apiDownload(`/api/knowledge/${item.id}/file`, item.fileName ?? 'download').catch(
                          (err) => toast.error(err instanceof ApiError ? err.message : 'Download failed.')
                        )
                      }
                    >
                      <FileDown className="h-4 w-4" aria-hidden="true" />
                      Download {item.fileName.length > 24 ? `${item.fileName.slice(0, 22)}…` : item.fileName}
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    onClick={() => archiveMutation.mutate(!item.archived)}
                    disabled={archiveMutation.isPending}
                  >
                    {item.archived ? (
                      <ArchiveRestore className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Archive className="h-4 w-4" aria-hidden="true" />
                    )}
                    {item.archived ? 'Unarchive' : 'Archive'}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setTrashOpen(true)}>
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    Move to trash
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </div>
      </div>

      {/* Failed state */}
      {isFailed && (
        <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5" role="alert">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="font-medium text-destructive">Processing failed</p>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {item.processingError || 'Something went wrong while processing this item.'}
              </p>
              <Button
                size="sm"
                variant="outline"
                className="mt-3"
                onClick={() => retryMutation.mutate()}
                disabled={retryMutation.isPending}
              >
                {retryMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                )}
                Retry processing
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Duplicate flag — ingestion detected identical content elsewhere */}
      {item.duplicateOf && (
        <div
          className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4"
          role="status"
        >
          <Copy className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
              Possible duplicate
            </p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              This looks like the same content as{' '}
              <a
                href={`#/app/knowledge/${item.duplicateOf.id}`}
                className="font-medium text-foreground underline underline-offset-2"
              >
                {item.duplicateOf.title}
              </a>
              . Both copies are kept — nothing was deleted.
            </p>
          </div>
          <Button variant="outline" size="sm" className="h-8 shrink-0 rounded-lg" asChild>
            <a href={`#/app/knowledge/${item.duplicateOf.id}`}>Open original</a>
          </Button>
        </div>
      )}

      {/* Body grid */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        {/* Main column */}
        <div className="min-w-0 space-y-6">
          {/* AI summary — gold-accented callout, live while processing */}
          <FadeIn
            delay={0.05}
            className={cn(
              'rounded-2xl border border-brand-deep/20 bg-brand-soft/30 p-5 sm:p-6',
              isProcessing && 'noema-ring-live'
            )}
          >
            <div className="flex items-center gap-2.5">
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand text-brand-ink"
                aria-hidden="true"
              >
                <Sparkles className="h-4 w-4" />
              </span>
              <p className="noema-label">AI summary</p>
            </div>
            {isProcessing && !item.summary ? (
              <div className="mt-3 space-y-2">
                <SkeletonText className="h-4 w-full" />
                <SkeletonText className="h-4 w-11/12" />
                <SkeletonText className="h-4 w-3/4" />
              </div>
            ) : item.summary ? (
              <p className="mt-3 text-sm leading-relaxed text-foreground">{item.summary}</p>
            ) : (
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                {item.status === 'ready' ? 'No summary generated.' : 'A summary will appear once processing completes.'}
              </p>
            )}
          </FadeIn>

          {/* Content — reading card */}
          <FadeIn delay={0.1} className="noema-topline rounded-2xl border bg-card noema-shadow-soft p-5 sm:p-6 lg:p-8">
            <div className="flex items-center justify-between gap-3">
              <p className="noema-label">{isNote ? 'Note content' : 'Extracted text'}</p>
              {isNote && item.canEdit && (
                <Button variant="outline" size="sm" onClick={() => setEditContentOpen(true)}>
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                  Edit content
                </Button>
              )}
            </div>
            <div className="mt-3">
              {isProcessing && !(isNote ? item.content : item.extractedText) ? (
                <div className="space-y-2">
                  <SkeletonText className="h-4 w-full" />
                  <SkeletonText className="h-4 w-full" />
                  <SkeletonText className="h-4 w-5/6" />
                  <SkeletonText className="h-4 w-2/3" />
                </div>
              ) : isNote ? (
                item.content ? (
                  <div className="noema-prose">
                    <p className="whitespace-pre-wrap">{item.content}</p>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">This note has no content.</p>
                )
              ) : item.extractedText ? (
                <div className="noema-inset noema-scroll max-h-96 overflow-y-auto p-4">
                  <p className="noema-prose whitespace-pre-wrap">{item.extractedText}</p>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {item.status === 'ready'
                    ? 'No extracted text available.'
                    : 'Extracted text will appear once processing completes.'}
                </p>
              )}
            </div>
            {item.status === 'ready' && item.processingError && (
              <div
                className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-400"
                role="alert"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <p>Extraction warning: {item.processingError}</p>
              </div>
            )}
          </FadeIn>

          {/* Ask CTA */}
          <FadeIn delay={0.15}>
            <button
              type="button"
              onClick={() => router.go(`/app/ask?item=${item.id}`)}
              className="noema-press group flex w-full items-center justify-center gap-2.5 rounded-2xl border border-border bg-card px-5 py-4 text-sm font-medium text-muted-foreground noema-shadow-soft transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-deep/30 hover:text-foreground hover:shadow-[var(--shadow-lift)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <MessageSquareText className="h-4 w-4 text-brand-text" aria-hidden="true" />
              Ask a question about this item
            </button>
          </FadeIn>
        </div>

        {/* Sidebar */}
        <div className="min-w-0 space-y-4">
          {/* Details */}
          <FadeIn delay={0.1} className="rounded-2xl border bg-card noema-shadow-soft p-5">
            <p className="noema-label">Details</p>
            <dl className="mt-3 space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="shrink-0 text-muted-foreground">Status</dt>
                <dd className="text-right">
                  <StatusBadge status={item.status} />
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="shrink-0 text-muted-foreground">Source</dt>
                <dd className="min-w-0 text-right">
                  {item.originalUrl ? (
                    <a
                      href={item.originalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="noema-link inline-flex max-w-[170px] items-center gap-1 truncate text-brand-text"
                    >
                      {hostname ?? item.originalUrl}
                      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                    </a>
                  ) : item.fileName ? (
                    <span className="block truncate">{item.fileName}</span>
                  ) : (
                    <span className="text-muted-foreground">Manual</span>
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="shrink-0 text-muted-foreground">Created</dt>
                <dd className="noema-count truncate text-right">{timeAgo(item.createdAt)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="shrink-0 text-muted-foreground">Updated</dt>
                <dd className="noema-count truncate text-right">{timeAgo(item.updatedAt)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="shrink-0 text-muted-foreground">Project</dt>
                <dd className="min-w-0 text-right">
                  {item.project ? (
                    <a
                      href={`#/app/projects/${item.project.id}`}
                      className="inline-flex items-center gap-1.5 hover:text-brand-text"
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: item.project.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.project.name}</span>
                    </a>
                  ) : (
                    <span className="text-muted-foreground">No project</span>
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="shrink-0 text-muted-foreground">Visibility</dt>
                <dd>{visibilityLabel}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="shrink-0 text-muted-foreground">Indexed</dt>
                <dd className="noema-count text-right">
                  {item.chunkCount} {item.chunkCount === 1 ? 'passage' : 'passages'}
                </dd>
              </div>
              {item.fileSize != null && (
                <div className="flex items-center justify-between gap-3">
                  <dt className="shrink-0 text-muted-foreground">File</dt>
                  <dd className="noema-count truncate text-right">
                    {formatFileSize(item.fileSize)}
                    {item.mimeType ? ` · ${item.mimeType}` : ''}
                  </dd>
                </div>
              )}
              {item.tags.length > 0 && (
                <div className="flex items-start justify-between gap-3">
                  <dt className="shrink-0 text-muted-foreground">Tags</dt>
                  <dd className="flex flex-wrap justify-end gap-1">
                    {item.tags.map((t) => (
                      <span key={t} className="noema-chip">
                        {t}
                      </span>
                    ))}
                  </dd>
                </div>
              )}
            </dl>
          </FadeIn>

          {/* Actions */}
          <FadeIn delay={0.15} className="rounded-2xl border bg-card noema-shadow-soft p-5">
            <p className="noema-label">Actions</p>
            <div className="mt-3 grid gap-2">
              {item.canEdit && (
                <Button variant="outline" size="sm" className="noema-press justify-start" onClick={() => setEditDetailsOpen(true)}>
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                  Edit details
                </Button>
              )}
              {item.canEdit && (
                <Button variant="outline" size="sm" className="noema-press justify-start" onClick={() => setMoveOpen(true)}>
                  <FolderKanban className="h-4 w-4" aria-hidden="true" />
                  Move to project
                </Button>
              )}
              {isNote && item.canEdit && (
                <Button variant="outline" size="sm" className="noema-press justify-start" onClick={() => setEditContentOpen(true)}>
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                  Edit content
                </Button>
              )}
              <Button variant="outline" size="sm" className="noema-press justify-start" onClick={exportMarkdown}>
                <Download className="h-4 w-4" aria-hidden="true" />
                Export as Markdown
              </Button>
              {item.sourceType === 'upload' && item.fileName && (
                <Button
                  variant="outline"
                  size="sm"
                  className="noema-press justify-start"
                  onClick={() =>
                    apiDownload(`/api/knowledge/${item.id}/file`, item.fileName ?? 'download').catch(
                      (err) => toast.error(err instanceof ApiError ? err.message : 'Download failed.')
                    )
                  }
                >
                  <FileDown className="h-4 w-4" aria-hidden="true" />
                  Download file
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                className="noema-press justify-start"
                onClick={() => archiveMutation.mutate(!item.archived)}
                disabled={archiveMutation.isPending}
              >
                {item.archived ? (
                  <ArchiveRestore className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Archive className="h-4 w-4" aria-hidden="true" />
                )}
                {item.archived ? 'Unarchive' : 'Archive'}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="noema-press justify-start text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => setTrashOpen(true)}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Move to trash
              </Button>
            </div>
          </FadeIn>

          {/* AI insights — topics & entities */}
          <FadeIn delay={0.2} className="rounded-2xl border bg-card noema-shadow-soft p-5">
            <div className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-brand-text" aria-hidden="true" />
              <p className="noema-label">AI insights</p>
            </div>
            {isProcessing && item.topics.length === 0 && item.entities.length === 0 ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                <SkeletonBlock className="h-6 w-16 rounded-full" />
                <SkeletonBlock className="h-6 w-20 rounded-full" />
                <SkeletonBlock className="h-6 w-14 rounded-full" />
              </div>
            ) : (
              <>
                {item.topics.length > 0 ? (
                  <div className="mt-3">
                    <p className="text-xs font-medium text-muted-foreground">Topics</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {item.topics.map((t) => (
                        <span key={t} className="noema-chip" data-tone="brand">
                          {t}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : (
                  !isProcessing && (
                    <p className="mt-3 text-sm text-muted-foreground">
                      {item.status === 'ready' ? 'No topics detected.' : 'Topics will appear once processing completes.'}
                    </p>
                  )
                )}
                {item.entities.length > 0 && (
                  <div className={item.topics.length > 0 ? 'mt-4 border-t border-border/70 pt-4' : 'mt-3'}>
                    <p className="text-xs font-medium text-muted-foreground">Entities</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {item.entities.map((e) => (
                        <span key={e} className="noema-chip">
                          {e}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </FadeIn>

          {/* Related knowledge */}
          <FadeIn delay={0.25} className="rounded-2xl border bg-card noema-shadow-soft p-5">
            <p className="noema-label">Related knowledge</p>
            {item.related.length > 0 ? (
              <div className="mt-1">
                {item.related.map((r) => (
                  <a
                    key={r.id}
                    href={`#/app/knowledge/${r.id}`}
                    className="group flex items-start gap-2.5 rounded-xl px-2 py-2 transition-colors hover:bg-accent/40"
                  >
                    <span
                      className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-accent transition-colors group-hover:bg-brand-soft/70"
                      aria-hidden="true"
                    >
                      <ContentTypeIcon type={r.contentType} className="h-3.5 w-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="noema-link min-w-0 truncate text-sm font-medium transition-colors group-hover:text-brand-text">
                          {r.title}
                        </span>
                        <span className="noema-chip hidden sm:inline-flex">{TYPE_LABELS[r.contentType] ?? r.contentType}</span>
                      </span>
                      {r.summary && (
                        <span className="mt-0.5 block truncate text-xs text-muted-foreground">{r.summary}</span>
                      )}
                    </span>
                  </a>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">Nothing related yet.</p>
            )}
          </FadeIn>
        </div>
      </div>

      {/* Edit details dialog */}
      <EditDetailsDialog
        item={item}
        open={editDetailsOpen}
        onOpenChange={setEditDetailsOpen}
        saving={updateMutation.isPending}
        onSave={(patch) => updateMutation.mutate({ patch, message: 'Details saved' })}
      />

      {/* Move to project dialog */}
      <MoveProjectDialog
        item={item}
        projects={projectsData?.projects ?? []}
        open={moveOpen}
        onOpenChange={setMoveOpen}
        saving={updateMutation.isPending}
        onSave={(patch) => updateMutation.mutate({ patch, message: 'Project updated' })}
      />

      {/* Edit content dialog */}
      <EditContentDialog
        item={item}
        open={editContentOpen}
        onOpenChange={setEditContentOpen}
        saving={updateMutation.isPending}
        onSave={(content) =>
          updateMutation.mutate({ patch: { content }, message: 'Content saved — reprocessing started' })
        }
      />

      {/* Trash confirmation */}
      <AlertDialog open={trashOpen} onOpenChange={setTrashOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Move “{item.title}” to trash?</AlertDialogTitle>
            <AlertDialogDescription>
              This moves the item to trash. You can restore it later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setTrashOpen(false)
                trashMutation.mutate()
              }}
            >
              Move to trash
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function EditDetailsDialog({
  item,
  open,
  onOpenChange,
  saving,
  onSave,
}: {
  item: KnowledgeDetailData
  open: boolean
  onOpenChange: (v: boolean) => void
  saving: boolean
  onSave: (patch: Record<string, unknown>) => void
}) {
  const [title, setTitle] = useState(item.title)
  const [tags, setTags] = useState(item.tags.join(', '))
  const [visibility, setVisibility] = useState(item.visibility === 'private' ? 'private' : 'workspace')
  // Re-sync form state when the dialog opens for (possibly new) item data.
  const [syncedItem, setSyncedItem] = useState<typeof item | null>(null)
  if (open && syncedItem !== item) {
    setSyncedItem(item)
    setTitle(item.title)
    setTags(item.tags.join(', '))
    setVisibility(item.visibility === 'private' ? 'private' : 'workspace')
  }

  const save = () => {
    const parsedTags = tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
    onSave({ title: title.trim() || item.title, tags: parsedTags, visibility })
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit details</DialogTitle>
          <DialogDescription>Update the title, tags and visibility of this item.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="edit-title">Title</Label>
            <Input id="edit-title" className="noema-field" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="edit-tags">Tags</Label>
            <Input
              id="edit-tags"
              className="noema-field"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="Comma-separated"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="edit-visibility">Visibility</Label>
            <Select value={visibility} onValueChange={setVisibility}>
              <SelectTrigger id="edit-visibility" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="workspace">Workspace — visible to members</SelectItem>
                <SelectItem value="private">Private — only you</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            Save changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function MoveProjectDialog({
  item,
  projects,
  open,
  onOpenChange,
  saving,
  onSave,
}: {
  item: KnowledgeDetailData
  projects: ProjectSummary[]
  open: boolean
  onOpenChange: (v: boolean) => void
  saving: boolean
  onSave: (patch: Record<string, unknown>) => void
}) {
  const [projectId, setProjectId] = useState(item.projectId ?? 'none')
  const [syncedProjectItem, setSyncedProjectItem] = useState<typeof item | null>(null)
  if (open && syncedProjectItem !== item) {
    setSyncedProjectItem(item)
    setProjectId(item.projectId ?? 'none')
  }

  const save = () => {
    onSave({ projectId: projectId === 'none' ? null : projectId })
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Move to project</DialogTitle>
          <DialogDescription>Group this item with related knowledge in a project.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="move-project">Project</Label>
          <Select value={projectId} onValueChange={setProjectId}>
            <SelectTrigger id="move-project" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">No project</SelectItem>
              {projects.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            Move
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function EditContentDialog({
  item,
  open,
  onOpenChange,
  saving,
  onSave,
}: {
  item: KnowledgeDetailData
  open: boolean
  onOpenChange: (v: boolean) => void
  saving: boolean
  onSave: (content: string) => void
}) {
  const [content, setContent] = useState(item.content ?? '')
  const [syncedContentItem, setSyncedContentItem] = useState<typeof item | null>(null)
  if (open && syncedContentItem !== item) {
    setSyncedContentItem(item)
    setContent(item.content ?? '')
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Edit content</DialogTitle>
          <DialogDescription>
            Saving reprocesses this note — summary, topics and search index will be updated.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="edit-content">Content</Label>
          <Textarea
            id="edit-content"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            className="min-h-64 noema-field"
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              onSave(content)
              onOpenChange(false)
            }}
            disabled={saving || !content.trim()}
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            Save &amp; reprocess
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
