// Knowledge library — filterable, paginated list of knowledge items.
'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from '@/app/router'
import { useSessionStore } from '@/app/session-store'
import { api, jsonBody } from '@/lib/noema/client'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ContentTypeIcon, StatusBadge, TYPE_LABELS } from '@/components/noema/shared/status'
import { EmptyState, ErrorNote, LoadingRows } from '@/components/noema/shared/states'
import { Stagger, StaggerItem } from '@/components/noema/shared/motion'
import { PageHeader, PageToolbar } from '@/components/noema/shared/page'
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { toast } from 'sonner'
import { formatDistanceToNow } from 'date-fns'
import { Archive, ChevronLeft, ChevronRight, LayoutGrid, LibraryBig, Link2, MessageSquareText, MoreHorizontal, Plus, Rows3, Search, SearchX, Trash2, X } from 'lucide-react'
import { cn } from '@/lib/utils'

function timeAgo(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return formatDistanceToNow(d, { addSuffix: true })
}

interface KnowledgeListResponse {
  items: KnowledgeListItem[]
  total: number
  page: number
  pageCount: number
}

const TYPE_FILTERS = [
  { value: 'all', label: 'All types' },
  { value: 'note', label: 'Note' },
  { value: 'url', label: 'Web page' },
  { value: 'file', label: 'File' },
  { value: 'image', label: 'Image' },
  { value: 'agent-report', label: 'Agent report' },
]

const STATUS_FILTERS = [
  { value: 'all', label: 'All statuses' },
  { value: 'ready', label: 'Ready' },
  { value: 'processing', label: 'Processing' },
  { value: 'pending', label: 'Pending' },
  { value: 'failed', label: 'Failed' },
]

const SORT_OPTIONS = [
  { value: 'recent', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'title', label: 'Title A–Z' },
]

/** Layout switcher state — persisted so the library always opens the way you left it. */
type KnowledgeLayout = 'grid' | 'list'
const LAYOUT_STORAGE_KEY = 'noema-knowledge-view'

function readStoredLayout(): KnowledgeLayout {
  if (typeof window === 'undefined') return 'grid'
  try {
    return window.localStorage.getItem(LAYOUT_STORAGE_KEY) === 'list' ? 'list' : 'grid'
  } catch {
    return 'grid'
  }
}

/** v5 row treatment — restrained hover: a -1px lift and a gold hairline growing on the left edge. */
const ROW_HOVER =
  'group relative transition-[background-color,translate] duration-200 hover:-translate-y-px hover:bg-accent/40 ' +
  'before:pointer-events-none before:absolute before:left-0 before:top-1/2 before:h-0 before:w-[3px] before:-translate-y-1/2 before:rounded-full ' +
  'before:bg-[linear-gradient(180deg,var(--brand),var(--brand-deep))] before:transition-[height] before:duration-200 ' +
  'hover:before:h-[55%]'

export function KnowledgeView() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const session = useSessionStore((s) => s.session)
  const workspaceId = session?.activeWorkspaceId ?? ''

  const [searchInput, setSearchInput] = useState('')
  const [q, setQ] = useState('')
  const [type, setType] = useState('all')
  const [projectId, setProjectId] = useState('all')
  const [status, setStatus] = useState('all')
  const [sort, setSort] = useState('recent')
  const [page, setPage] = useState(1)
  const [trashTarget, setTrashTarget] = useState<KnowledgeListItem | null>(null)
  const [layout, setLayout] = useState<KnowledgeLayout>(readStoredLayout)

  // Persist the layout choice (grid cards vs dense rows) across sessions.
  useEffect(() => {
    try {
      window.localStorage.setItem(LAYOUT_STORAGE_KEY, layout)
    } catch {
      // Storage unavailable (private mode) — the choice just won't persist.
    }
  }, [layout])

  // Debounced search input → query parameter.
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(searchInput.trim())
      setPage(1)
    }, 300)
    return () => clearTimeout(t)
  }, [searchInput])

  // Reset pagination whenever a filter changes (adjust during render).
  const [lastFilterKey, setLastFilterKey] = useState(`${type}|${projectId}|${status}|${sort}`)
  const filterKey = `${type}|${projectId}|${status}|${sort}`
  if (filterKey !== lastFilterKey) {
    setLastFilterKey(filterKey)
    setPage(1)
  }

  const { data: projectsData } = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () =>
      api<{ projects: ProjectSummary[] }>(
        `/api/projects${workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : ''}`
      ),
  })

  const searchParams = useMemo(() => {
    const params = new URLSearchParams()
    if (q) params.set('q', q)
    if (type !== 'all') params.set('type', type)
    if (projectId !== 'all') params.set('projectId', projectId)
    if (status !== 'all') params.set('status', status)
    params.set('sort', sort)
    params.set('page', String(page))
    if (workspaceId) params.set('workspaceId', workspaceId)
    return params.toString()
  }, [q, type, projectId, status, sort, page, workspaceId])

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['knowledge', 'list', { q, type, projectId, status, sort, page, workspaceId }],
    queryFn: () => api<KnowledgeListResponse>(`/api/knowledge?${searchParams}`),
    refetchInterval: (query) =>
      query.state.data?.items.some((i) => i.status === 'pending' || i.status === 'processing')
        ? 3000
        : false,
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['knowledge'] })
    void queryClient.invalidateQueries({ queryKey: ['overview'] })
  }

  const archiveMutation = useMutation({
    mutationFn: (id: string) => api(`/api/knowledge/${id}/archive`, jsonBody({ archived: true })),
    onSuccess: () => {
      invalidate()
      toast.success('Moved to archive')
    },
    onError: (err: Error) => toast.error(err.message || 'Could not archive the item'),
  })

  const trashMutation = useMutation({
    mutationFn: (id: string) => api(`/api/knowledge/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      invalidate()
      toast.success('Moved to trash — you can restore it later')
    },
    onError: (err: Error) => toast.error(err.message || 'Could not move the item to trash'),
  })

  const copyLink = async (id: string) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/#/app/knowledge/${id}`)
      toast.success('Link copied to clipboard')
    } catch {
      toast.error('Could not copy the link')
    }
  }

  /** Row/card overflow menu — one source of truth so every layout offers the exact same actions. */
  const renderItemMenu = (item: KnowledgeListItem, hoverReveal = false) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={cn(
            'noema-press h-8 w-8 [&_svg]:transition-transform [&_svg]:duration-200 hover:[&_svg]:scale-110',
            hoverReveal &&
              'text-muted-foreground opacity-100 transition-opacity duration-150 focus-visible:opacity-100 data-[state=open]:opacity-100 sm:opacity-0 sm:group-hover:opacity-100'
          )}
          aria-label={`Actions for ${item.title}`}
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem onClick={() => router.go(`/app/ask?item=${item.id}`)}>
          <MessageSquareText className="h-4 w-4" aria-hidden="true" />
          Ask about this
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void copyLink(item.id)}>
          <Link2 className="h-4 w-4" aria-hidden="true" />
          Copy link
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => archiveMutation.mutate(item.id)}
          disabled={archiveMutation.isPending}
        >
          <Archive className="h-4 w-4" aria-hidden="true" />
          Archive
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="text-destructive focus:text-destructive"
          onClick={() => setTrashTarget(item)}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Move to trash
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )

  const hasActiveFilters = q !== '' || type !== 'all' || projectId !== 'all' || status !== 'all'

  const clearFilters = () => {
    setSearchInput('')
    setType('all')
    setProjectId('all')
    setStatus('all')
    setSort('recent')
  }

  const pageCount = data?.pageCount ?? 1

  return (
    <div className="space-y-6">
      {/* Header + toolbar */}
      <PageHeader
        eyebrow="Knowledge"
        title={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            Library
            {data && (
              <span className="noema-chip noema-count">
                {data.total} {data.total === 1 ? 'item' : 'items'}
              </span>
            )}
          </span>
        }
        description="Everything you&apos;ve captured — searchable and answerable."
        actions={
          <button
            type="button"
            className="btn-3d-ink noema-press noema-ripple h-10 px-4 text-sm"
            onClick={() => router.go('/app/knowledge/new')}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add knowledge
          </button>
        }
      />

      <PageToolbar>
        <div className="noema-inset noema-field flex h-10 w-full items-center gap-2.5 pl-3.5 pr-2 sm:w-72 lg:max-w-sm lg:flex-1">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Filter by title or content…"
            aria-label="Filter knowledge by title or content"
            className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          {searchInput !== '' && (
            <button
              type="button"
              onClick={() => setSearchInput('')}
              aria-label="Clear search"
              className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={type} onValueChange={setType}>
            <SelectTrigger size="sm" className="w-[130px]" aria-label="Filter by type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TYPE_FILTERS.map((f) => (
                <SelectItem key={f.value} value={f.value}>
                  {f.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={projectId} onValueChange={setProjectId}>
            <SelectTrigger size="sm" className="w-[150px]" aria-label="Filter by project">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All projects</SelectItem>
              <SelectItem value="none">No project</SelectItem>
              {(projectsData?.projects ?? []).map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger size="sm" className="w-[140px]" aria-label="Filter by status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_FILTERS.map((f) => (
                <SelectItem key={f.value} value={f.value}>
                  {f.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={sort} onValueChange={setSort}>
            <SelectTrigger size="sm" className="w-[150px]" aria-label="Sort">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORT_OPTIONS.map((f) => (
                <SelectItem key={f.value} value={f.value}>
                  {f.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="noema-seg" role="group" aria-label="Knowledge layout">
            <button
              type="button"
              className="noema-seg-item"
              data-active={layout === 'grid'}
              aria-pressed={layout === 'grid'}
              aria-label="Grid view"
              title="Grid view"
              onClick={() => setLayout('grid')}
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Grid</span>
            </button>
            <button
              type="button"
              className="noema-seg-item"
              data-active={layout === 'list'}
              aria-pressed={layout === 'list'}
              aria-label="List view"
              title="List view"
              onClick={() => setLayout('list')}
            >
              <Rows3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">List</span>
            </button>
          </div>
        </div>
      </PageToolbar>

      {/* List */}
      {isError ? (
        <ErrorNote
          message={error instanceof Error ? error.message : 'Could not load knowledge'}
          onRetry={() => void refetch()}
        />
      ) : isLoading ? (
        <LoadingRows rows={5} />
      ) : !data || data.items.length === 0 ? (
        hasActiveFilters ? (
          <EmptyState
            icon={SearchX}
            title="No results for these filters"
            description="Try different search terms or clear a filter."
            action={{ label: 'Clear filters', onClick: clearFilters }}
          />
        ) : (
          <EmptyState
            icon={LibraryBig}
            title="Your knowledge library is empty"
            description="Add a note, save a web page, or upload a file to get started."
            action={{ label: 'Add knowledge', onClick: () => router.go('/app/knowledge/new') }}
          />
        )
      ) : (
        <>
          {layout === 'grid' ? (
            <div
              className={cn(
                'noema-panel overflow-hidden transition-opacity duration-200',
                isFetching && 'opacity-70'
              )}
            >
              <Stagger className="divide-y divide-border/70" gap={0.05} y={10}>
                {data.items.map((item) => (
                  <StaggerItem
                    key={item.id}
                    className={cn(ROW_HOVER, 'flex items-start gap-3.5 px-4 py-4 sm:px-5')}
                  >
                    <span
                      className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent transition-colors duration-200 group-hover:bg-brand-soft/70"
                      aria-hidden="true"
                    >
                      <ContentTypeIcon type={item.contentType} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <a
                        href={`#/app/knowledge/${item.id}`}
                        className="noema-link block truncate text-sm font-medium transition-colors duration-150 group-hover:text-brand-text"
                      >
                        {item.title}
                      </a>
                      {item.summary && (
                        <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                          {item.summary}
                        </p>
                      )}
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-muted-foreground">
                        <span>{TYPE_LABELS[item.contentType] ?? item.contentType}</span>
                        {item.project && (
                          <a
                            href={`#/app/projects/${item.project.id}`}
                            className="inline-flex items-center gap-1 transition-colors hover:text-foreground"
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: item.project.color }}
                              aria-hidden="true"
                            />
                            {item.project.name}
                          </a>
                        )}
                        {item.topics.slice(0, 3).map((t) => (
                          <span key={t} className="noema-chip">
                            {t}
                          </span>
                        ))}
                        <span className="noema-count ml-auto hidden sm:inline">{timeAgo(item.createdAt)}</span>
                      </div>
                      {(item.status === 'processing' || item.status === 'pending') && (
                        <div
                          className="noema-progress mt-2 max-w-64"
                          role="progressbar"
                          aria-valuenow={item.progress}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`Processing, ${item.progress}%`}
                        >
                          <div className="noema-progress-bar" style={{ width: `${item.progress}%` }} />
                        </div>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <StatusBadge status={item.status} className="hidden sm:inline-flex" />
                      {renderItemMenu(item)}
                    </div>
                  </StaggerItem>
                ))}
              </Stagger>
            </div>
          ) : (
            <div
              className={cn(
                'noema-panel p-2 transition-opacity duration-200',
                isFetching && 'opacity-70'
              )}
            >
              <Stagger className="flex flex-col gap-1" gap={0.04} y={8}>
                {data.items.map((item) => (
                  <StaggerItem key={item.id} className="noema-row group">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent transition-colors duration-200 group-hover:bg-brand-soft/70"
                      aria-hidden="true"
                    >
                      <ContentTypeIcon type={item.contentType} className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-2">
                        <a
                          href={`#/app/knowledge/${item.id}`}
                          className="noema-link min-w-0 truncate text-sm font-medium transition-colors duration-150 group-hover:text-brand-text"
                        >
                          {item.title}
                        </a>
                        <span className="noema-count ml-auto hidden shrink-0 text-[11px] text-muted-foreground sm:inline">
                          {timeAgo(item.createdAt)}
                        </span>
                      </div>
                      <div className="mt-0.5 flex min-w-0 items-center gap-2">
                        <p className="min-w-0 truncate text-xs text-muted-foreground">
                          {item.summary ?? TYPE_LABELS[item.contentType] ?? item.contentType}
                        </p>
                        {item.project && (
                          <a
                            href={`#/app/projects/${item.project.id}`}
                            className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground transition-colors duration-150 hover:text-foreground"
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: item.project.color }}
                              aria-hidden="true"
                            />
                            <span className="hidden xl:inline">{item.project.name}</span>
                          </a>
                        )}
                        {item.topics.slice(0, 2).map((t) => (
                          <span key={t} className="noema-chip hidden shrink-0 lg:inline-flex">
                            {t}
                          </span>
                        ))}
                        {(item.status === 'processing' || item.status === 'pending') && (
                          <span className="ml-auto flex shrink-0 items-center gap-1.5">
                            <span
                              className="noema-progress block w-14"
                              role="progressbar"
                              aria-valuenow={item.progress}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-label={`Processing ${item.title}, ${item.progress}%`}
                            >
                              <span
                                className="noema-progress-bar block"
                                style={{ width: `${item.progress}%` }}
                              />
                            </span>
                            <span className="noema-count text-[11px]">{item.progress}%</span>
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <StatusBadge status={item.status} className="hidden md:inline-flex" />
                      {renderItemMenu(item, true)}
                    </div>
                  </StaggerItem>
                ))}
              </Stagger>
            </div>
          )}

          {/* Pagination */}
          <div className="flex items-center justify-between gap-3">
            <p className="noema-count text-xs text-muted-foreground">
              Showing {data.page}/{pageCount || 1} · {data.total} {data.total === 1 ? 'item' : 'items'}
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                className="noema-press"
                disabled={page <= 1 || isLoading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="noema-press"
                disabled={page >= pageCount || isLoading}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </>
      )}

      {/* Trash confirmation */}
      <AlertDialog open={trashTarget !== null} onOpenChange={(v) => !v && setTrashTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Move “{trashTarget?.title}” to trash?</AlertDialogTitle>
            <AlertDialogDescription>
              This moves the item to trash. You can restore it later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (trashTarget) trashMutation.mutate(trashTarget.id)
                setTrashTarget(null)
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
