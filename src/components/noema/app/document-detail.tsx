// Document detail — markdown editor with live preview, metadata controls
// (type, project), version tracking on content saves, export and delete.
'use client'

import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { formatDistanceToNow } from 'date-fns'
import { toast } from 'sonner'
import { ArrowLeft, Bot, Download, Eye, FileCode, FileText, Globe, Loader2, Pencil, Printer, Save, Trash2 } from 'lucide-react'

import { useRouter } from '@/app/router'
import { api, ApiError } from '@/lib/noema/client'
import { AnswerMarkdown } from '@/components/noema/shared/answer-markdown'
import { exportDocument } from '@/components/noema/shared/doc-export'
import { EmptyState, ErrorNote, SkeletonBlock } from '@/components/noema/shared/states'
import { FadeIn, ScrollProgress } from '@/components/noema/shared/motion'
import type { DocumentData, ProjectSummary } from '@/components/noema/shared/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

const DOC_TYPES: { value: string; label: string }[] = [
  { value: 'brief', label: 'Brief' },
  { value: 'report', label: 'Report' },
  { value: 'summary', label: 'Summary' },
  { value: 'plan', label: 'Plan' },
  { value: 'other', label: 'Other' },
]

function docTypeLabel(docType: string): string {
  return DOC_TYPES.find((t) => t.value === docType)?.label ?? docType
}

function timeAgo(iso: string): string {
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true })
  } catch {
    return ''
  }
}

interface DocumentDetailData {
  document: DocumentData & { content: string; source: string; version: number }
}

/** Reading progress — a hairline of gold tracking scroll through the document. */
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

export function DocumentDetail({ id: propId }: { id?: string }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const match = router.path.match(/^\/app\/documents\/([^/?#]+)/)
  const id = propId ?? match?.[1] ?? null

  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [originalContent, setOriginalContent] = useState('')
  const [syncedAt, setSyncedAt] = useState<string | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [mode, setMode] = useState<'edit' | 'preview'>('edit')

  const detailQuery = useQuery({
    queryKey: ['noema-document', id],
    queryFn: () => api<DocumentDetailData>(`/api/documents/${id}`),
    enabled: !!id,
  })

  const projectsQuery = useQuery({
    queryKey: ['noema-projects'],
    queryFn: () => api<{ projects: ProjectSummary[] }>('/api/projects'),
  })

  const docData = detailQuery.data?.document

  // Apply server state on load and after saves — without clobbering local
  // edits. Adjusting during render keeps this reactive without effects.
  if (
    docData &&
    docData.updatedAt !== syncedAt &&
    content === originalContent
  ) {
    setTitle(docData.title)
    setContent(docData.content)
    setOriginalContent(docData.content)
    setSyncedAt(docData.updatedAt)
  }

  const patch = async (payload: Record<string, unknown>): Promise<boolean> => {
    try {
      await api(`/api/documents/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      })
      void queryClient.invalidateQueries({ queryKey: ['noema-document', id] })
      void queryClient.invalidateQueries({ queryKey: ['noema-documents'] })
      return true
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not save the docData.')
      return false
    }
  }

  const [saving, setSaving] = useState(false)
  const dirty = content !== originalContent

  const saveContent = async () => {
    if (!dirty || saving || !docData) return
    setSaving(true)
    const ok = await patch({ content })
    if (ok) {
      setOriginalContent(content)
      toast.success(`Saved — v${(docData.version ?? 1) + 1}`)
    }
    setSaving(false)
  }

  const saveTitle = async () => {
    if (!docData) return
    const next = title.trim()
    if (!next) {
      setTitle(docData.title) // Never save an empty title — restore instead.
      return
    }
    if (next === docData.title) return
    const ok = await patch({ title: next })
    if (ok) toast.success('Title updated')
  }

  const deleteMutation = useMutation({
    mutationFn: () => api(`/api/documents/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Document deleted')
      void queryClient.invalidateQueries({ queryKey: ['noema-documents'] })
      void queryClient.invalidateQueries({ queryKey: ['overview'] })
      router.go('/app/documents')
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not delete the docData.')
    },
  })

  const exportMarkdown = () => {
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${title.trim() || 'document'}.md`
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    URL.revokeObjectURL(url)
    toast('Exported as markdown')
  }

  if (!id) {
    return <ErrorNote message="No document specified." />
  }

  if (detailQuery.isLoading) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-8 w-56" />
        <SkeletonBlock className="h-[60vh] rounded-2xl" />
      </div>
    )
  }

  if (detailQuery.isError || !docData) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" size="sm" onClick={() => router.go('/app/documents')} className="-ml-2 noema-link">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All documents
        </Button>
        <ErrorNote
          message={
            detailQuery.error instanceof ApiError
              ? detailQuery.error.message
              : 'Could not load this docData.'
          }
          onRetry={() => void detailQuery.refetch()}
        />
      </div>
    )
  }

  return (
    <div className="relative space-y-6">
      <ReadingProgress />

      <Button variant="ghost" size="sm" onClick={() => router.go('/app/documents')} className="-ml-2 w-fit noema-link">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All documents
      </Button>

      {/* Header: editable title + meta */}
      <div className="space-y-2.5">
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
          aria-label="Document title"
          className="noema-display-sm h-auto w-full border-0 bg-transparent px-0 text-2xl tracking-[-0.03em] shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 dark:bg-transparent sm:text-[1.9rem]"
          placeholder="Untitled document"
        />
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-muted-foreground">
          <span className="noema-chip" data-tone="brand">
            {docTypeLabel(docData.docType)}
          </span>
          <span className="inline-flex items-center gap-1">
            {docData.source === 'agent' ? (
              <Bot className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Pencil className="h-3 w-3" aria-hidden="true" />
            )}
            {docData.source === 'agent' ? 'Agent' : 'Manual'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="noema-count">v{docData.version ?? 1}</span>
          <span aria-hidden="true">·</span>
          <span className="noema-count">Updated {timeAgo(docData.updatedAt)}</span>
          {docData.project && (
            <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: docData.project.color }}
                aria-hidden="true"
              />
              {docData.project.name}
            </span>
          )}
        </div>
      </div>

      {/* Body grid — editor + metadata side panel */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        {/* Main column */}
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="noema-seg" role="group" aria-label="Editing mode">
              <button
                type="button"
                className="noema-seg-item noema-press"
                data-active={mode === 'edit'}
                aria-pressed={mode === 'edit'}
                onClick={() => setMode('edit')}
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
              </button>
              <button
                type="button"
                className="noema-seg-item noema-press"
                data-active={mode === 'preview'}
                aria-pressed={mode === 'preview'}
                onClick={() => setMode('preview')}
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Preview
              </button>
            </div>
            <div className="flex items-center gap-2.5">
              {dirty && (
                <span className="noema-pop flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
                  <span
                    className="noema-dot noema-pulse"
                    data-tone="warning"
                    data-pulse="true"
                    aria-hidden="true"
                  />
                  Unsaved changes
                </span>
              )}
              <button
                type="button"
                className="btn-3d-ink noema-press noema-ripple h-9 px-4 text-sm"
                onClick={() => void saveContent()}
                disabled={!dirty || saving}
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="h-4 w-4" aria-hidden="true" />
                )}
                Save
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    className="noema-press h-9 w-9"
                    aria-label="Export document"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
                  <DropdownMenuItem onClick={() => exportDocument(title, content, 'md')}>
                    <FileText className="h-4 w-4" aria-hidden="true" /> Markdown (.md)
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => exportDocument(title, content, 'txt')}>
                    <FileCode className="h-4 w-4" aria-hidden="true" /> Plain text (.txt)
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => exportDocument(title, content, 'html')}>
                    <Globe className="h-4 w-4" aria-hidden="true" /> HTML (.html)
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => exportDocument(title, content, 'print')}>
                    <Printer className="h-4 w-4" aria-hidden="true" /> Print / PDF
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          {mode === 'edit' ? (
            <Textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              aria-label="Document content (markdown)"
              placeholder="Write in markdown…"
              className="noema-field min-h-[60vh] w-full resize-y rounded-2xl border bg-card p-5 font-sans text-[15px] leading-7 noema-shadow-soft focus-visible:border-brand-deep/40 sm:p-6"
            />
          ) : content.trim() ? (
            <FadeIn className="noema-topline min-h-[60vh] rounded-2xl border bg-card noema-shadow-soft p-5 sm:p-8">
              <AnswerMarkdown content={content} citations={[]} />
            </FadeIn>
          ) : (
            <EmptyState
              title="Nothing to preview yet"
              description="Start writing in the Edit tab — markdown is supported."
            />
          )}
        </div>

        {/* Side column */}
        <div className="min-w-0 space-y-4">
          {/* Details */}
          <FadeIn delay={0.05} className="rounded-2xl border bg-card noema-shadow-soft p-5">
            <p className="noema-label">Details</p>
            <div className="mt-3 space-y-2.5">
              <Select
                value={docData.docType}
                onValueChange={(v) => {
                  if (v !== docData.docType) void patch({ docType: v })
                }}
              >
                <SelectTrigger size="sm" className="w-full" aria-label="Document type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DOC_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={docData.projectId ?? 'none'}
                onValueChange={(v) => void patch({ projectId: v === 'none' ? null : v })}
              >
                <SelectTrigger size="sm" className="w-full" aria-label="Project">
                  <SelectValue placeholder="No project" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No project</SelectItem>
                  {(projectsQuery.data?.projects ?? []).map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <dl className="mt-4 space-y-2.5 border-t border-border/70 pt-4 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="shrink-0 text-muted-foreground">Source</dt>
                <dd>{docData.source === 'agent' ? 'Agent' : 'Manual'}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="shrink-0 text-muted-foreground">Version</dt>
                <dd className="noema-count">v{docData.version ?? 1}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="shrink-0 text-muted-foreground">Updated</dt>
                <dd className="noema-count truncate text-right">{timeAgo(docData.updatedAt)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="shrink-0 text-muted-foreground">Created</dt>
                <dd className="noema-count truncate text-right">{timeAgo(docData.createdAt)}</dd>
              </div>
            </dl>
          </FadeIn>

          {/* Actions */}
          <FadeIn delay={0.1} className="rounded-2xl border bg-card noema-shadow-soft p-5">
            <p className="noema-label">Actions</p>
            <div className="mt-3 grid gap-2">
              <Button variant="outline" size="sm" className="noema-press justify-start" onClick={exportMarkdown}>
                <Download className="h-4 w-4" aria-hidden="true" /> Export .md
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="noema-press justify-start text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" /> Delete
              </Button>
            </div>
          </FadeIn>
        </div>
      </div>

      {/* Delete confirmation (permanent) */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this document?</AlertDialogTitle>
            <AlertDialogDescription>
              “{docData.title}” will be permanently deleted — including its version history. This
              cannot be undone.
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
