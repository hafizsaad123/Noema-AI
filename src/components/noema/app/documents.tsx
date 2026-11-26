// Documents — briefs, reports and plans created in Noema AI. List with type
// filters, create dialog, and agent delegation entry point.
'use client'

import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { formatDistanceToNow } from 'date-fns'
import { toast } from 'sonner'
import { Bot, FileText, Loader2, MoreHorizontal, Pencil, Plus, Trash2, Upload, X } from 'lucide-react'

import { useRouter } from '@/app/router'
import { api, jsonBody, ApiError } from '@/lib/noema/client'
import { EmptyState, ErrorNote, LoadingRows } from '@/components/noema/shared/states'
import { Stagger, StaggerItem } from '@/components/noema/shared/motion'
import { PageHeader, PageToolbar } from '@/components/noema/shared/page'
import type { DocumentData, ProjectSummary } from '@/components/noema/shared/types'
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

/** v6 — deep links (?new=1, ?import=1) open the composer / importer once; the
 *  param is replaced away so reload and back-button history stay clean. */
type DocFilter = 'all' | 'brief' | 'report' | 'summary' | 'plan'

const IMPORT_ACCEPT =
  '.md,.markdown,.txt,.csv,.json,.docx,.pptx,.xlsx,.pdf,text/markdown,text/plain'
const IMPORT_MAX_FILES = 10

const DOC_TYPES: { value: string; label: string }[] = [
  { value: 'brief', label: 'Brief' },
  { value: 'report', label: 'Report' },
  { value: 'summary', label: 'Summary' },
  { value: 'plan', label: 'Plan' },
  { value: 'other', label: 'Other' },
]

const FILTER_SEGMENTS: { value: DocFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'brief', label: 'Briefs' },
  { value: 'report', label: 'Reports' },
  { value: 'summary', label: 'Summaries' },
  { value: 'plan', label: 'Plans' },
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

export function DocumentsView() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [createOpen, setCreateOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [filter, setFilter] = useState<DocFilter>('all')
  const [deleteTarget, setDeleteTarget] = useState<DocumentData | null>(null)

  // Deep link: /app/documents?new=1 (e.g. from the command palette) opens the
  // “New document” composer. The open state is derived from the route and
  // adjusted during render, so re-triggering the deep link while this view is
  // already open works too.
  const wantsNew = router.query.get('new') === '1'
  const [seenNewParam, setSeenNewParam] = useState(false)
  if (wantsNew !== seenNewParam) {
    setSeenNewParam(wantsNew)
    if (wantsNew) setCreateOpen(true)
  }

  // Deep link: /app/documents?import=1 opens the file importer — same pattern.
  const wantsImport = router.query.get('import') === '1'
  const [seenImportParam, setSeenImportParam] = useState(false)
  if (wantsImport !== seenImportParam) {
    setSeenImportParam(wantsImport)
    if (wantsImport) setImportOpen(true)
  }

  // Clear the deep-link params without adding a history entry, so reload and
  // the back button behave normally.
  useEffect(() => {
    if (router.query.get('new') === '1' || router.query.get('import') === '1') {
      router.go('/app/documents', { replace: true })
    }
  }, [router])

  const documentsQuery = useQuery({
    queryKey: ['noema-documents'],
    queryFn: () => api<{ documents: DocumentData[] }>('/api/documents'),
  })

  const projectsQuery = useQuery({
    queryKey: ['noema-projects'],
    queryFn: () => api<{ projects: ProjectSummary[] }>('/api/projects'),
  })

  const createMutation = useMutation({
    mutationFn: (payload: { title: string; content: string; docType?: string; projectId?: string }) =>
      api<{ id: string }>('/api/documents', jsonBody(payload)),
    onSuccess: (res) => {
      toast.success('Document created')
      setCreateOpen(false)
      void queryClient.invalidateQueries({ queryKey: ['noema-documents'] })
      void queryClient.invalidateQueries({ queryKey: ['overview'] })
      router.go(`/app/documents/${res.id}`)
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not create the document.')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api(`/api/documents/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Document deleted')
      setDeleteTarget(null)
      void queryClient.invalidateQueries({ queryKey: ['noema-documents'] })
      void queryClient.invalidateQueries({ queryKey: ['overview'] })
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not delete the document.')
    },
  })

  const documents = documentsQuery.data?.documents ?? []
  const filtered =
    filter === 'all' ? documents : documents.filter((d) => d.docType === filter)

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Knowledge"
        title="Documents"
        description="Briefs, reports and plans created in Noema AI."
        actions={
          <>
            <Button
              variant="outline"
              className="noema-press h-10 px-4 text-sm"
              onClick={() => setImportOpen(true)}
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              Import
            </Button>
            <button
              type="button"
              className="btn-3d-ink noema-press noema-ripple h-10 px-4 text-sm"
              onClick={() => setCreateOpen(true)}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New document
            </button>
          </>
        }
      />

      <PageToolbar>
        <div className="noema-seg" role="group" aria-label="Filter documents by type">
          {FILTER_SEGMENTS.map((seg) => (
            <button
              key={seg.value}
              type="button"
              className="noema-seg-item"
              data-active={filter === seg.value}
              aria-pressed={filter === seg.value}
              onClick={() => setFilter(seg.value)}
            >
              {seg.label}
            </button>
          ))}
        </div>
        {documents.length > 0 && (
          <p className="noema-count hidden text-xs text-muted-foreground sm:block">
            {filtered.length} of {documents.length} {documents.length === 1 ? 'document' : 'documents'}
          </p>
        )}
      </PageToolbar>

      {documentsQuery.isLoading ? (
        <LoadingRows rows={4} />
      ) : documentsQuery.isError ? (
        <ErrorNote message="Could not load documents." onRetry={() => void documentsQuery.refetch()} />
      ) : documents.length === 0 ? (
        <div className="flex flex-col items-center gap-4">
          <EmptyState
            icon={FileText}
            title="No documents yet"
            description="Create one manually, or let an agent draft it from your knowledge."
          />
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button size="sm" className="noema-press" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" /> New document
            </Button>
            <Button size="sm" variant="outline" className="noema-press" onClick={() => router.go('/app/agents')}>
              <Bot className="h-4 w-4" aria-hidden="true" /> Delegate to an agent
            </Button>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title={`No ${docTypeLabel(filter)}s yet`}
          description="Try a different filter, or create a new document."
        />
      ) : (
        <div className="noema-panel p-2">
          <Stagger className="flex flex-col gap-1" gap={0.05} y={10}>
            {filtered.map((doc) => (
              <StaggerItem key={doc.id} className="noema-row group">
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent transition-colors duration-200 group-hover:bg-brand-soft/70"
                  aria-hidden="true"
                >
                  <FileText className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                </span>
                <button
                  type="button"
                  onClick={() => router.go(`/app/documents/${doc.id}`)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text"
                  aria-label={`Open ${doc.title}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium transition-colors duration-150 group-hover:text-brand-text">
                      {doc.title}
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                      <span className="noema-chip">{docTypeLabel(doc.docType)}</span>
                      <span className="inline-flex items-center gap-1">
                        {doc.source === 'agent' ? (
                          <Bot className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                        )}
                        {doc.source === 'agent' ? 'Agent' : 'Manual'}
                      </span>
                      {doc.project && (
                        <span className="inline-flex max-w-[160px] items-center gap-1">
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full"
                            style={{ backgroundColor: doc.project.color }}
                            aria-hidden="true"
                          />
                          <span className="truncate">{doc.project.name}</span>
                        </span>
                      )}
                      <span className="noema-count">v{doc.version ?? 1}</span>
                    </span>
                  </span>
                  <span className="noema-count shrink-0 text-xs text-muted-foreground">
                    {timeAgo(doc.updatedAt)}
                  </span>
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="noema-press h-8 w-8 shrink-0 text-muted-foreground opacity-100 transition-opacity duration-150 focus-visible:opacity-100 data-[state=open]:opacity-100 [&_svg]:transition-transform [&_svg]:duration-200 hover:[&_svg]:scale-110 sm:opacity-0 sm:group-hover:opacity-100"
                      aria-label={`Options for ${doc.title}`}
                    >
                      <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-40">
                    <DropdownMenuItem onClick={() => router.go(`/app/documents/${doc.id}`)}>
                      <Pencil className="h-4 w-4" aria-hidden="true" /> Open
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      onClick={() => setDeleteTarget(doc)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" /> Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </StaggerItem>
            ))}
          </Stagger>
        </div>
      )}

      {/* Create dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg">
          {createOpen && (
            <NewDocumentForm
              projects={projectsQuery.data?.projects ?? []}
              submitting={createMutation.isPending}
              onCancel={() => setCreateOpen(false)}
              onSubmit={(payload) => createMutation.mutate(payload)}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Import dialog (files → documents) */}
      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="sm:max-w-lg">
          {importOpen && <ImportDialog onClose={() => setImportOpen(false)} />}
        </DialogContent>
      </Dialog>

      {/* Delete confirmation (permanent) */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this document?</AlertDialogTitle>
            <AlertDialogDescription>
              “{deleteTarget?.title}” will be permanently deleted. This cannot be undone.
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

/** File size chip helper for the import list. */
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/**
 * Import dialog — drag-drop or pick up to 10 files; the API converts each one
 * into a document and reports per-file failures. Mounted only while open, so
 * the selection resets whenever the dialog closes.
 */
function ImportDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient()
  const [files, setFiles] = useState<File[]>([])
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const addFiles = (incoming: File[]) => {
    if (incoming.length === 0) return
    if (files.length + incoming.length > IMPORT_MAX_FILES) {
      toast(`Only the first ${IMPORT_MAX_FILES} files can be imported at once — extras were skipped.`)
    }
    setFiles((prev) => [...prev, ...incoming].slice(0, IMPORT_MAX_FILES))
  }

  const importMutation = useMutation({
    mutationFn: (payload: File[]) => {
      const form = new FormData()
      payload.forEach((file) => form.append('files', file))
      return api<{
        imported: { id: string; title: string }[]
        failed: { name: string; error: string }[]
      }>('/api/documents/import', { method: 'POST', body: form })
    },
    onSuccess: (res) => {
      if (res.imported.length > 0) {
        toast.success(`Imported ${res.imported.length} document${res.imported.length === 1 ? '' : 's'}`)
      }
      if (res.failed.length > 0) {
        toast.error(`Could not import “${res.failed[0].name}”: ${res.failed[0].error}`)
      }
      void queryClient.invalidateQueries({ queryKey: ['noema-documents'] })
      void queryClient.invalidateQueries({ queryKey: ['overview'] })
      onClose()
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Import failed.')
    },
  })

  return (
    <>
      <DialogHeader>
        <DialogTitle>Import documents</DialogTitle>
        <DialogDescription>
          Drop files to turn them into documents — text, markdown, CSV, JSON, Word, PowerPoint,
          Excel and PDF are supported.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={IMPORT_ACCEPT}
          className="hidden"
          onChange={(e) => {
            addFiles(Array.from(e.target.files ?? []))
            e.target.value = '' // allow re-picking the same file
          }}
        />
        <button
          type="button"
          className={
            'flex w-full flex-col items-center gap-2 rounded-xl border border-dashed p-6 text-center transition-colors duration-150 ' +
            (dragging
              ? 'border-brand-deep/60 bg-brand-soft/30'
              : 'border-border bg-accent/50 hover:border-brand-deep/40')
          }
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={(e) => {
            e.preventDefault()
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false)
          }}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            addFiles(Array.from(e.dataTransfer?.files ?? []))
          }}
        >
          <Upload className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
          <span className="text-sm font-medium">Drop files here or click to browse</span>
          <span className="text-xs text-muted-foreground">
            Up to {IMPORT_MAX_FILES} files, 5 MB each — PDFs are extracted with AI, best-effort.
          </span>
        </button>

        {files.length > 0 && (
          <ul className="max-h-44 space-y-1.5 overflow-y-auto noema-scroll">
            {files.map((file, index) => (
              <li
                key={`${file.name}-${index}`}
                className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-accent/50 px-3 py-2 text-xs"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="truncate">{file.name}</span>
                  <span className="noema-count shrink-0 text-muted-foreground">
                    {formatBytes(file.size)}
                  </span>
                </span>
                <button
                  type="button"
                  className="noema-press flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground"
                  onClick={() => setFiles((prev) => prev.filter((_, i) => i !== index))}
                  aria-label={`Remove ${file.name}`}
                  disabled={importMutation.isPending}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={importMutation.isPending}>
            Cancel
          </Button>
          <button
            type="button"
            className="btn-3d noema-press noema-ripple h-9 px-4 text-sm"
            disabled={files.length === 0 || importMutation.isPending}
            onClick={() => importMutation.mutate(files)}
          >
            {importMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="h-4 w-4" aria-hidden="true" />
            )}
            {importMutation.isPending
              ? 'Importing…'
              : `Import ${files.length} file${files.length === 1 ? '' : 's'}`}
          </button>
        </DialogFooter>
      </div>
    </>
  )
}

function NewDocumentForm({
  projects,
  onSubmit,
  onCancel,
  submitting,
}: {
  projects: ProjectSummary[]
  onSubmit: (payload: { title: string; content: string; docType?: string; projectId?: string }) => void
  onCancel: () => void
  submitting: boolean
}) {
  const [title, setTitle] = useState('')
  const [docType, setDocType] = useState('brief')
  const [projectId, setProjectId] = useState('none')
  const [content, setContent] = useState('')

  return (
    <>
      <DialogHeader>
        <DialogTitle>New document</DialogTitle>
        <DialogDescription>
          Start a document here — you can also ask an agent to draft one from your knowledge.
        </DialogDescription>
      </DialogHeader>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (!title.trim() || submitting) return
          onSubmit({
            title: title.trim(),
            // The API requires content — seed a clean starter when left blank.
            content: content.trim() || `# ${title.trim()}\n\n`,
            docType,
            ...(projectId !== 'none' ? { projectId } : {}),
          })
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="doc-title">Title</Label>
          <Input
            id="doc-title"
            className="noema-field"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Atlas launch brief"
            required
            autoFocus
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="doc-type">Type</Label>
            <Select value={docType} onValueChange={setDocType}>
              <SelectTrigger id="doc-type" className="w-full">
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
          </div>
          <div className="space-y-2">
            <Label htmlFor="doc-project">Project</Label>
            <Select value={projectId} onValueChange={setProjectId}>
              <SelectTrigger id="doc-project" className="w-full">
                <SelectValue placeholder="No project" />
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
        </div>
        <div className="space-y-2">
          <Label htmlFor="doc-content">Starter content</Label>
          <Textarea
            id="doc-content"
            className="noema-field"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Optional — markdown is supported. Leave blank to start with a clean outline."
            rows={5}
          />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <button
            type="submit"
            className="btn-3d-ink noema-press noema-ripple h-9 px-4 text-sm"
            disabled={!title.trim() || submitting}
          >
            Create document
          </button>
        </DialogFooter>
      </form>
    </>
  )
}
