// Add knowledge — quick note, web page capture, and file upload.
'use client'

import { useRef, useState } from 'react'
import { useRouter } from '@/app/router'
import { useSessionStore } from '@/app/session-store'
import { api, jsonBody, ApiError } from '@/lib/noema/client'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { LucideIcon } from 'lucide-react'
import type { KnowledgeListItem, ProjectSummary } from '@/components/noema/shared/types'
import { Stagger, StaggerItem, FadeIn } from '@/components/noema/shared/motion'
import { PageHeader } from '@/components/noema/shared/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Check, FileUp, Globe, Loader2, NotebookPen, Save, Upload, X, XCircle } from 'lucide-react'

type TabValue = 'note' | 'url' | 'upload'

const SOURCE_OPTIONS: { key: TabValue; label: string; description: string; icon: LucideIcon }[] = [
  { key: 'note', label: 'Quick note', description: 'Write a thought — Noema AI structures it', icon: NotebookPen },
  { key: 'url', label: 'Web page', description: 'Paste a link — readable text is extracted', icon: Globe },
  { key: 'upload', label: 'Upload files', description: 'Drop documents — processed in the background', icon: Upload },
]

const ACCEPTED_EXTENSIONS = [
  'pdf', 'docx', 'xlsx', 'xls', 'pptx',
  'txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'html', 'htm', 'xml', 'yml', 'yaml', 'log',
  'png', 'jpg', 'jpeg', 'gif', 'webp',
  'ts', 'tsx', 'js', 'jsx', 'py', 'rb', 'go', 'rs', 'java', 'c', 'cpp', 'h', 'hpp',
  'cs', 'php', 'sql', 'sh', 'css', 'scss', 'vue', 'swift', 'kt',
]
const ACCEPT_ATTR = ACCEPTED_EXTENSIONS.map((e) => `.${e}`).join(',')
const MAX_FILE_SIZE = 15 * 1024 * 1024
const MAX_FILES = 5

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

interface UploadResult {
  created: { id: string; title: string }[]
  errors: { name: string; error: string }[]
}

export function KnowledgeNew() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const session = useSessionStore((s) => s.session)
  const workspaceId = session?.activeWorkspaceId ?? ''

  const tabParam = router.query.get('tab')
  const validTab: TabValue = tabParam === 'url' || tabParam === 'upload' ? tabParam : 'note'
  const [tab, setTab] = useState<TabValue>(validTab)
  // Follow ?tab= changes (e.g. from the global "Add" menu) — adjust during render.
  const [syncedTab, setSyncedTab] = useState(validTab)
  if (validTab !== syncedTab) {
    setSyncedTab(validTab)
    setTab(validTab)
  }

  const { data: projectsData } = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () =>
      api<{ projects: ProjectSummary[] }>(
        `/api/projects${workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : ''}`
      ),
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['knowledge'] })
    void queryClient.invalidateQueries({ queryKey: ['overview'] })
  }

  // ---- Quick note ----
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [tagsInput, setTagsInput] = useState('')
  const [visibility, setVisibility] = useState<'workspace' | 'private'>('workspace')

  // ---- Shared project selection ----
  const [projectId, setProjectId] = useState('none')

  const projectSelect = (
    <div className="space-y-2">
      <Label htmlFor="new-project">Project</Label>
      <Select value={projectId} onValueChange={setProjectId}>
        <SelectTrigger id="new-project" className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="none">No project</SelectItem>
          {(projectsData?.projects ?? []).map((p) => (
            <SelectItem key={p.id} value={p.id}>
              {p.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )

  const noteMutation = useMutation({
    mutationFn: () => {
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
      const body: Record<string, unknown> = {
        title: title.trim() || content.trim().slice(0, 60),
        content: content.trim(),
        visibility,
      }
      if (projectId !== 'none') body.projectId = projectId
      if (tags.length > 0) body.tags = tags
      return api<KnowledgeListItem>('/api/knowledge', jsonBody(body))
    },
    onSuccess: (item) => {
      invalidate()
      toast.success('Note added — processing started')
      router.go(`/app/knowledge/${item.id}`)
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 409) {
        const duplicateOf = (err.data as { duplicateOf?: string }).duplicateOf
        toast.error(err.message || 'A note with this title already exists', {
          ...(duplicateOf
            ? {
                action: {
                  label: 'View it',
                  onClick: () => router.go(`/app/knowledge/${duplicateOf}`),
                },
              }
            : {}),
        })
      } else {
        toast.error(err instanceof Error ? err.message : 'Could not save the note')
      }
    },
  })

  // ---- Web page ----
  const [url, setUrl] = useState('')
  const [urlError, setUrlError] = useState<string | null>(null)

  const urlMutation = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = { url: url.trim() }
      if (projectId !== 'none') body.projectId = projectId
      return api<{ id: string }>('/api/knowledge/url', jsonBody(body))
    },
    onSuccess: (res) => {
      invalidate()
      toast.success('Capturing page…')
      router.go(`/app/knowledge/${res.id}`)
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Could not capture the page'),
  })

  const saveUrl = () => {
    const trimmed = url.trim()
    if (!trimmed) {
      setUrlError('Enter a web page URL first.')
      return
    }
    try {
      const parsed = new URL(trimmed)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        setUrlError('Only http and https URLs are supported.')
        return
      }
    } catch {
      setUrlError('That doesn’t look like a valid URL.')
      return
    }
    setUrlError(null)
    urlMutation.mutate()
  }

  // ---- Upload ----
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<File[]>([])
  const [fileErrors, setFileErrors] = useState<string[]>([])
  const [dragging, setDragging] = useState(false)
  const [uploadResult, setUploadResult] = useState<UploadResult | null>(null)

  const addFiles = (incoming: File[]) => {
    setUploadResult(null)
    const errs: string[] = []
    const next = [...files]
    for (const f of incoming) {
      if (next.length >= MAX_FILES) {
        errs.push(`${f.name}: only ${MAX_FILES} files can be uploaded at once`)
        continue
      }
      const ext = f.name.split('.').pop()?.toLowerCase() ?? ''
      if (!ACCEPTED_EXTENSIONS.includes(ext)) {
        errs.push(`${f.name}: unsupported file type`)
        continue
      }
      if (f.size > MAX_FILE_SIZE) {
        errs.push(`${f.name}: larger than 15 MB`)
        continue
      }
      if (next.some((x) => x.name === f.name && x.size === f.size)) {
        errs.push(`${f.name}: already selected`)
        continue
      }
      next.push(f)
    }
    setFileErrors(errs)
    setFiles(next)
  }

  const removeFile = (index: number) => {
    setFiles((prev) => prev.filter((_, i) => i !== index))
  }

  const uploadMutation = useMutation({
    mutationFn: async () => {
      const fd = new FormData()
      for (const f of files) fd.append('files', f)
      if (projectId !== 'none') fd.append('projectId', projectId)
      return api<UploadResult>('/api/upload', { method: 'POST', body: fd })
    },
    onSuccess: (res) => {
      setUploadResult(res)
      setFiles([])
      setFileErrors([])
      invalidate()
      if (res.created.length > 0) {
        toast.success(`${res.created.length} ${res.created.length === 1 ? 'file' : 'files'} uploaded`)
      } else if (res.errors.length > 0) {
        toast.error('Upload finished with errors')
      }
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Upload failed'),
  })

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6">
      <PageHeader
        eyebrow="Knowledge"
        title="Add knowledge"
        description="Capture anything — Noema AI processes it in the background."
      />

      {/* Source type selector */}
      <Stagger className="grid gap-3 sm:grid-cols-3" gap={0.07}>
        {SOURCE_OPTIONS.map((source) => {
          const active = tab === source.key
          const Icon = source.icon
          return (
            <StaggerItem key={source.key} className="h-full">
              <button
                type="button"
                onClick={() => setTab(source.key)}
                aria-pressed={active}
                data-selected={active}
                className={cn(
                  'noema-press noema-sheen group relative flex h-full w-full flex-col items-start gap-3 rounded-2xl border p-4 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                  active
                    ? 'border-brand-deep bg-brand-soft/40 shadow-[var(--shadow-soft)]'
                    : 'border-border bg-card noema-shadow-soft hover:-translate-y-0.5 hover:border-brand-deep/30 hover:shadow-[var(--shadow-lift)]'
                )}
              >
                <span
                  className={cn(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors duration-200',
                    active
                      ? 'bg-brand text-brand-ink'
                      : 'bg-accent text-muted-foreground group-hover:bg-brand-soft/70'
                  )}
                  aria-hidden="true"
                >
                  <Icon className="h-5 w-5" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-foreground">{source.label}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                    {source.description}
                  </span>
                </span>
                <span
                  className={cn(
                    'absolute right-3.5 top-3.5 flex h-5 w-5 items-center justify-center rounded-full border transition-colors duration-200',
                    active ? 'border-brand-deep bg-brand text-brand-ink' : 'border-border bg-card text-transparent'
                  )}
                  aria-hidden="true"
                >
                  {active && <Check className="noema-pop h-3 w-3" />}
                </span>
              </button>
            </StaggerItem>
          )
        })}
      </Stagger>

      {/* Capture form — re-animates gently when the step changes */}
      <FadeIn key={tab} delay={0.12}>
        {tab === 'note' ? (
          /* Quick note */
          <div className="space-y-4 rounded-2xl border bg-card noema-shadow-soft p-5 sm:p-6">
            <div className="space-y-2">
              <Label htmlFor="note-title">Title</Label>
              <Input
                id="note-title"
                className="noema-field"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Optional — derived from the note if left empty"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="note-content">Content</Label>
              <Textarea
                id="note-content"
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Write anything — a thought, a decision, meeting notes…"
                className="min-h-48 noema-field"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {projectSelect}
              <div className="space-y-2">
                <Label htmlFor="note-visibility">Visibility</Label>
                <Select value={visibility} onValueChange={(v) => setVisibility(v as 'workspace' | 'private')}>
                  <SelectTrigger id="note-visibility" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="workspace">Workspace — visible to members</SelectItem>
                    <SelectItem value="private">Private — only you</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="note-tags">Tags</Label>
              <Input
                id="note-tags"
                className="noema-field"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="research, pricing, q3"
                aria-describedby="note-tags-hint"
              />
              <p id="note-tags-hint" className="text-xs text-muted-foreground">
                Comma-separated. Tags help you group related knowledge.
              </p>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                className="btn-3d-ink noema-press noema-ripple h-10 px-5 text-sm"
                onClick={() => noteMutation.mutate()}
                disabled={!content.trim() || noteMutation.isPending}
              >
                {noteMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="h-4 w-4" aria-hidden="true" />
                )}
                Save note
              </button>
            </div>
          </div>
        ) : tab === 'url' ? (
          /* Save a web page */
          <div className="space-y-4 rounded-2xl border bg-card noema-shadow-soft p-5 sm:p-6">
            <div className="space-y-2">
              <Label htmlFor="page-url">Web page URL</Label>
              <Input
                id="page-url"
                className="noema-field"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value)
                  setUrlError(null)
                }}
                placeholder="https://…"
                inputMode="url"
                aria-invalid={urlError !== null}
                aria-describedby={urlError ? 'page-url-error' : undefined}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') saveUrl()
                }}
              />
              {urlError && (
                <p id="page-url-error" className="text-xs text-destructive" role="alert">
                  {urlError}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                Noema AI fetches the page and extracts readable text automatically.
              </p>
            </div>
            {projectSelect}
            <div className="flex justify-end">
              <button
                type="button"
                className="btn-3d-ink noema-press noema-ripple h-10 px-5 text-sm"
                onClick={saveUrl}
                disabled={!url.trim() || urlMutation.isPending}
              >
                {urlMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Globe className="h-4 w-4" aria-hidden="true" />
                )}
                Save page
              </button>
            </div>
          </div>
        ) : (
          /* Upload files */
          <div className="space-y-4 rounded-2xl border bg-card noema-shadow-soft p-5 sm:p-6">
            <div
              role="button"
              tabIndex={0}
              aria-label="Choose files to upload, or drag and drop"
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  fileInputRef.current?.click()
                }
              }}
              onDragOver={(e) => {
                e.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragging(false)
                addFiles(Array.from(e.dataTransfer.files))
              }}
              className={cn(
                'noema-field flex cursor-pointer flex-col items-center justify-center gap-2.5 rounded-2xl border border-dashed px-6 py-10 text-center outline-none transition-all duration-200 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                dragging
                  ? 'scale-[1.01] border-brand-deep bg-brand-soft/40 shadow-[var(--shadow-lift)]'
                  : 'border-input bg-muted/40 hover:border-brand-deep/40 hover:bg-accent/40'
              )}
            >
              <span
                className={cn(
                  'flex h-11 w-11 items-center justify-center rounded-xl border bg-card noema-shadow-soft transition-colors duration-200',
                  dragging ? 'noema-breathe border-brand-deep/40' : 'border-border'
                )}
                aria-hidden="true"
              >
                <FileUp
                  className={cn(
                    'h-5 w-5 transition-colors duration-200',
                    dragging ? 'text-brand-text' : 'text-muted-foreground'
                  )}
                />
              </span>
              <p className="text-sm font-medium">Drag &amp; drop files here</p>
              <p className="text-xs text-muted-foreground">
                or click to browse · up to {MAX_FILES} files · 15 MB each
              </p>
              <p className="text-[11px] text-muted-foreground">
                PDF, Word, Excel, PowerPoint, text, markdown, CSV, code and images
              </p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={ACCEPT_ATTR}
              className="hidden"
              onChange={(e) => {
                addFiles(Array.from(e.target.files ?? []))
                e.target.value = ''
              }}
              aria-hidden="true"
              tabIndex={-1}
            />

            {fileErrors.length > 0 && (
              <div className="space-y-1 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3" role="alert">
                {fileErrors.map((err) => (
                  <p key={err} className="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-400">
                    <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {err}
                  </p>
                ))}
              </div>
            )}

            {files.length > 0 && (
              <ul className="space-y-2">
                {files.map((f, i) => (
                  <li
                    key={`${f.name}-${f.size}`}
                    className="noema-inset group flex items-center gap-3 px-3 py-2 transition-colors duration-150 hover:border-brand-deep/25"
                  >
                    <FileUp className="h-4 w-4 shrink-0 text-muted-foreground transition-colors duration-200 group-hover:text-brand-text" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{f.name}</span>
                      <span className="noema-count block text-xs text-muted-foreground">
                        {formatFileSize(f.size)}
                      </span>
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="noema-press h-7 w-7 shrink-0"
                      aria-label={`Remove ${f.name}`}
                      onClick={() => removeFile(i)}
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}

            {projectSelect}

            <div className="flex items-center justify-end gap-4">
              {uploadMutation.isPending && (
                <div className="noema-progress w-40" aria-hidden="true">
                  <div className="noema-skeleton h-full w-full" />
                </div>
              )}
              <button
                type="button"
                className="btn-3d-ink noema-press noema-ripple h-10 px-5 text-sm"
                onClick={() => uploadMutation.mutate()}
                disabled={files.length === 0 || uploadMutation.isPending}
              >
                {uploadMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="h-4 w-4" aria-hidden="true" />
                )}
                Upload {files.length > 0 ? `${files.length} ${files.length === 1 ? 'file' : 'files'}` : 'files'}
              </button>
            </div>

            {uploadResult && (
              <div className="noema-inset space-y-4 p-4">
                {uploadResult.created.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="noema-label">Uploaded</p>
                    {uploadResult.created.map((c) => (
                      <a
                        key={c.id}
                        href={`#/app/knowledge/${c.id}`}
                        className="noema-pop group flex items-center gap-2 text-sm text-brand-text hover:underline"
                      >
                        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-[#0E7A4B]" aria-hidden="true">
                          <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="1.5" opacity="0.35" />
                          <path
                            d="M8 12.5l2.7 2.7L16 9.6"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="noema-draw"
                          />
                        </svg>
                        <span className="min-w-0 truncate">{c.title} — stored, processing started</span>
                        <span
                          className="noema-dot noema-pulse ml-auto shrink-0"
                          style={{ backgroundColor: 'var(--brand-deep)' }}
                          aria-hidden="true"
                        />
                      </a>
                    ))}
                  </div>
                )}
                {uploadResult.errors.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="noema-label">Failed</p>
                    {uploadResult.errors.map((e) => (
                      <p key={e.name} className="flex items-start gap-2 text-sm text-muted-foreground">
                        <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
                        {e.name}: {e.error}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </FadeIn>
    </div>
  )
}
