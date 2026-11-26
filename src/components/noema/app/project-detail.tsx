// Project detail — a scoped workspace surface: overview stats and activity,
// project knowledge, the decision log (with supersede flow), documents,
// and the full activity feed.
//
// v4 "Ink & Gold": a project hero band tinted with the project's own color,
// pill tabs that scroll on mobile, stat tiles, hairline row panels and
// elegant decision record cards.
'use client'

import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { format, formatDistanceToNow } from 'date-fns'
import { toast } from 'sonner'
import {
  Activity as ActivityIcon,
  ArrowLeft,
  Bot,
  FileText,
  GitBranch,
  Library,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Plus,
  Scale,
  Sparkles,
  Trash2,
} from 'lucide-react'

import { useRouter } from '@/app/router'
import { api, jsonBody, ApiError } from '@/lib/noema/client'
import { AnimatedNumber, FadeIn, ScrollProgress, Stagger, StaggerItem } from '@/components/noema/shared/motion'
import { StatTile } from '@/components/noema/shared/page'
import { ContentTypeIcon, StatusBadge } from '@/components/noema/shared/status'
import { EmptyState, ErrorNote, LoadingRows, SkeletonBlock } from '@/components/noema/shared/states'
import type { DecisionData } from '@/components/noema/shared/types'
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'

interface ProjectDetailData {
  project: {
    id: string
    name: string
    description: string | null
    color: string
    status: string
    createdAt: string
  }
  knowledge: {
    id: string
    title: string
    contentType: string
    status: string
    summary: string | null
    createdAt: string
    topics: string[]
  }[]
  decisions: DecisionData[]
  documents: { id: string; title: string; docType: string; source: string; updatedAt: string }[]
  activity: { id: string; type: string; summary: string; actor: string; createdAt: string }[]
  conversations: { id: string; title: string; updatedAt: string }[]
}

const PROJECT_COLORS = ['#E8B400', '#251D00', '#0E7A4B', '#B8860B', '#DC2626', '#C2410C', '#7C7362']

/** v5 row treatment — restrained hover: a -1px lift and a gold hairline growing on the left edge. */
const ROW_HOVER =
  'group relative transition-[background-color,translate] duration-200 hover:-translate-y-px hover:bg-accent/40 ' +
  'before:pointer-events-none before:absolute before:left-0 before:top-1/2 before:h-0 before:w-[3px] before:-translate-y-1/2 before:rounded-full ' +
  'before:bg-[linear-gradient(180deg,var(--brand),var(--brand-deep))] before:transition-[height] before:duration-200 ' +
  'hover:before:h-[55%]'

/** Reading progress — a hairline of gold tracking scroll through the project. */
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

const DECISION_STATUSES: { value: DecisionData['status']; label: string }[] = [
  { value: 'proposed', label: 'Proposed' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'superseded', label: 'Superseded' },
  { value: 'reversed', label: 'Reversed' },
]

const TAB_TRIGGER_CLASS =
  'h-auto shrink-0 whitespace-nowrap rounded-full px-4 py-1.5 text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[0_1px_2px_rgba(22,22,29,0.1),0_2px_6px_-2px_rgba(22,22,29,0.08)]'

function timeAgo(iso: string | null): string {
  if (!iso) return ''
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true })
  } catch {
    return ''
  }
}

export function ProjectDetail({ id: propId }: { id?: string }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const match = router.path.match(/^\/app\/projects\/([^/?#]+)/)
  const id = propId ?? match?.[1] ?? null

  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [decisionDialog, setDecisionDialog] = useState<{
    open: boolean
    supersede?: DecisionData
  }>({ open: false })
  const [statusTarget, setStatusTarget] = useState<DecisionData | null>(null)
  const [deleteDecisionTarget, setDeleteDecisionTarget] = useState<DecisionData | null>(null)

  const detailQuery = useQuery({
    queryKey: ['noema-project', id],
    queryFn: () => api<ProjectDetailData>(`/api/projects/${id}`),
    enabled: !!id,
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['noema-project', id] })
    void queryClient.invalidateQueries({ queryKey: ['noema-projects'] })
    // Also refresh the projects cache used by other workspace views.
    void queryClient.invalidateQueries({ queryKey: ['projects'] })
    void queryClient.invalidateQueries({ queryKey: ['overview'] })
  }

  const patchMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      api(`/api/projects/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      toast.success('Project updated')
      setEditOpen(false)
      invalidate()
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not update the project.')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: () => api(`/api/projects/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Project deleted')
      void queryClient.invalidateQueries({ queryKey: ['noema-projects'] })
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
      void queryClient.invalidateQueries({ queryKey: ['overview'] })
      router.go('/app/projects')
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not delete the project.')
    },
  })

  const intelligenceMutation = useMutation({
    mutationFn: () =>
      api<{ id: string }>(
        '/api/agents',
        jsonBody({
          request: `Summarize the current state of project "${detailQuery.data?.project.name ?? ''}" — progress, decisions, open questions and risks.`,
          projectId: id,
          workflow: 'project-intelligence',
        })
      ),
    onSuccess: (res) => {
      toast.success('Project intelligence task started')
      void queryClient.invalidateQueries({ queryKey: ['noema-agent-tasks'] })
      router.go(`/app/agents/${res.id}`)
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not start the task.')
    },
  })

  const decisionStatusMutation = useMutation({
    mutationFn: (vars: { decisionId: string; status: string }) =>
      api(`/api/decisions/${vars.decisionId}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status: vars.status }),
      }),
    onSuccess: () => {
      toast.success('Decision updated')
      setStatusTarget(null)
      invalidate()
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not update the decision.')
    },
  })

  const deleteDecisionMutation = useMutation({
    mutationFn: (decisionId: string) => api(`/api/decisions/${decisionId}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Decision deleted')
      setDeleteDecisionTarget(null)
      invalidate()
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not delete the decision.')
    },
  })

  if (!id) {
    return <ErrorNote message="No project specified." />
  }

  if (detailQuery.isLoading) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-8 w-52" />
        <LoadingRows rows={4} />
      </div>
    )
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" size="sm" onClick={() => router.go('/app/projects')} className="-ml-2">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All projects
        </Button>
        <ErrorNote
          message={
            detailQuery.error instanceof ApiError
              ? detailQuery.error.message
              : 'Could not load this project.'
          }
          onRetry={() => void detailQuery.refetch()}
        />
      </div>
    )
  }

  const { project, knowledge, decisions, documents, activity, conversations } = detailQuery.data

  return (
    <div className="relative flex flex-col gap-6">
      <ReadingProgress />

      {/* Header — hero band tinted with the project color */}
      <div className="flex flex-col gap-3">
        <Button variant="ghost" size="sm" onClick={() => router.go('/app/projects')} className="-ml-2 w-fit noema-link">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All projects
        </Button>
        <FadeIn>
          <div className="noema-panel relative overflow-hidden">
            <div
              aria-hidden="true"
              className="absolute inset-0"
              style={{
                background: `linear-gradient(118deg, ${project.color}17 0%, ${project.color}0a 42%, transparent 68%)`,
              }}
            />
            <div className="relative flex flex-col gap-4 p-5 sm:p-6 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span
                    className="noema-dot shrink-0"
                    style={{ backgroundColor: project.color }}
                    aria-hidden="true"
                  />
                  <h1 className="noema-display-sm break-words text-[1.55rem] text-foreground sm:text-[1.8rem]">
                    {project.name}
                  </h1>
                  <StatusBadge status={project.status} />
                </div>
                {project.description && (
                  <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
                    {project.description}
                  </p>
                )}
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                  <span className="noema-count">Created {format(new Date(project.createdAt), 'MMM d, yyyy')}</span>
                  <span aria-hidden="true">·</span>
                  <span className="noema-count font-semibold text-foreground/75">{knowledge.length}</span>
                  {' '}
                  {knowledge.length === 1 ? 'item' : 'items'}
                  <span aria-hidden="true">·</span>
                  <span className="noema-count font-semibold text-foreground/75">{decisions.length}</span>
                  {' '}
                  {decisions.length === 1 ? 'decision' : 'decisions'}
                  <span aria-hidden="true">·</span>
                  <span className="noema-count font-semibold text-foreground/75">{documents.length}</span>
                  {' '}
                  {documents.length === 1 ? 'document' : 'documents'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="noema-press"
                  onClick={() => router.go(`/app/ask?project=${project.id}`)}
                >
                  <MessageSquare className="h-4 w-4" aria-hidden="true" /> Ask about this project
                </Button>
                <Button
                  size="sm"
                  className="noema-press noema-ripple"
                  onClick={() => intelligenceMutation.mutate()}
                  disabled={intelligenceMutation.isPending}
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" /> Project intelligence
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="icon" aria-label="Project options">
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-44">
                    <DropdownMenuItem onClick={() => setEditOpen(true)}>
                      <Pencil className="h-4 w-4" /> Edit project
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      onClick={() => setDeleteOpen(true)}
                    >
                      <Trash2 className="h-4 w-4" /> Delete project
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          </div>
        </FadeIn>
      </div>

      <Tabs defaultValue="overview" className="gap-5">
        <div className="noema-scroll -mx-1 overflow-x-auto px-1">
          <TabsList className="h-auto w-full min-w-max gap-1 rounded-full border border-border/60 bg-muted p-1 sm:w-auto">
            <TabsTrigger value="overview" className={TAB_TRIGGER_CLASS}>
              Overview
            </TabsTrigger>
            <TabsTrigger value="knowledge" className={TAB_TRIGGER_CLASS}>
              Knowledge
            </TabsTrigger>
            <TabsTrigger value="decisions" className={TAB_TRIGGER_CLASS}>
              Decisions
            </TabsTrigger>
            <TabsTrigger value="documents" className={TAB_TRIGGER_CLASS}>
              Documents
            </TabsTrigger>
            <TabsTrigger value="activity" className={TAB_TRIGGER_CLASS}>
              Activity
            </TabsTrigger>
          </TabsList>
        </div>

        {/* Overview */}
        <TabsContent value="overview" className="noema-view-in space-y-5">
          <Stagger className="grid gap-4 sm:grid-cols-3" gap={0.07}>
            {[
              { label: 'Knowledge items', value: knowledge.length, icon: Library },
              { label: 'Decisions', value: decisions.length, icon: Scale },
              { label: 'Documents', value: documents.length, icon: FileText },
            ].map((stat) => {
              const Icon = stat.icon
              return (
                <StaggerItem key={stat.label} className="h-full">
                  <StatTile
                    className="h-full"
                    label={stat.label}
                    icon={<Icon className="h-4 w-4" aria-hidden="true" />}
                    value={<AnimatedNumber value={stat.value} />}
                  />
                </StaggerItem>
              )
            })}
          </Stagger>

          <section className="space-y-3">
            <h2 className="noema-label">Recent activity</h2>
            {activity.length === 0 ? (
              <EmptyState
                icon={ActivityIcon}
                title="Nothing has happened yet"
                description="Actions in this project will appear here as you work."
                className="py-10"
              />
            ) : (
              <ActivityList activity={activity.slice(0, 6)} />
            )}
          </section>

          {conversations.length > 0 && (
            <section className="space-y-3">
              <h2 className="noema-label">Conversations in this project</h2>
              <ul className="noema-panel overflow-hidden">
                {conversations.map((c) => (
                  <li key={c.id} className="border-b border-border/70 last:border-0">
                    <button
                      type="button"
                      onClick={() => router.go(`/app/ask?c=${c.id}`)}
                      className={cn(
                        ROW_HOVER,
                        'flex w-full items-center gap-3 px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:px-5'
                      )}
                    >
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent transition-colors duration-200 group-hover:bg-brand-soft/70"
                        aria-hidden="true"
                      >
                        <MessageSquare className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{c.title}</span>
                      <span className="noema-count shrink-0 text-xs text-muted-foreground">
                        {timeAgo(c.updatedAt)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </TabsContent>

        {/* Knowledge */}
        <TabsContent value="knowledge" className="noema-view-in space-y-3">
          {knowledge.length === 0 ? (
            <EmptyState
              icon={Library}
              title="No knowledge in this project yet"
              description="Add items from the library and move them here to scope answers and reports."
              action={{ label: 'Open knowledge library', onClick: () => router.go('/app/knowledge') }}
            />
          ) : (
            <ul className="noema-panel overflow-hidden">
              {knowledge.map((item) => (
                <li key={item.id} className="border-b border-border/70 last:border-0">
                  <button
                    type="button"
                    onClick={() => router.go(`/app/knowledge/${item.id}`)}
                    className={cn(
                      ROW_HOVER,
                      'flex w-full items-center gap-3 px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:px-5'
                    )}
                  >
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent transition-colors duration-200 group-hover:bg-brand-soft/70"
                      aria-hidden="true"
                    >
                      <ContentTypeIcon type={item.contentType} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{item.title}</span>
                      {item.summary && (
                        <span className="block truncate text-xs text-muted-foreground">
                          {item.summary}
                        </span>
                      )}
                    </span>
                    <span className="hidden shrink-0 sm:block">
                      <StatusBadge status={item.status} />
                    </span>
                    <span className="noema-count shrink-0 text-xs text-muted-foreground">
                      {timeAgo(item.createdAt)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>

        {/* Decisions */}
        <TabsContent value="decisions" className="noema-view-in space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">
              The project&apos;s decision log — history is never rewritten, only superseded.
            </p>
            <Button size="sm" className="noema-press noema-ripple shrink-0" onClick={() => setDecisionDialog({ open: true })}>
              <Plus className="h-4 w-4" aria-hidden="true" /> Record decision
            </Button>
          </div>
          {decisions.length === 0 ? (
            <EmptyState
              icon={Scale}
              title="No decisions recorded"
              description="Capture what was decided, why, and what alternatives were considered."
              action={{ label: 'Record decision', onClick: () => setDecisionDialog({ open: true }) }}
            />
          ) : (
            <Stagger as="ul" className="space-y-3" gap={0.05}>
              {decisions.map((d) => (
                <StaggerItem as="li" key={d.id}>
                  <article className="noema-panel p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold tracking-[-0.01em]">{d.title}</h3>
                          <StatusBadge status={d.status} />
                        </div>
                        <p className="text-sm leading-relaxed">{d.statement}</p>
                        {d.context && (
                          <p className="text-xs text-muted-foreground">Context: {d.context}</p>
                        )}
                        {d.rationale && (
                          <p className="text-sm text-muted-foreground">
                            <span className="font-medium text-foreground/70">Why: </span>
                            {d.rationale}
                          </p>
                        )}
                        {d.alternatives && (
                          <p className="text-xs text-muted-foreground">
                            Alternatives considered: {d.alternatives}
                          </p>
                        )}
                        {(d.evidence?.length ?? 0) > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {d.evidence.map(
                              (ev, i) =>
                                ev.itemId && (
                                  <button
                                    key={`${ev.itemId}-${i}`}
                                    type="button"
                                    onClick={() => router.go(`/app/knowledge/${ev.itemId}`)}
                                    className="noema-press inline-flex max-w-[240px] items-center gap-1 rounded-full border border-border/70 bg-muted/50 px-2.5 py-1 text-xs font-medium text-brand-text transition-colors duration-150 hover:border-brand-deep/35 hover:bg-brand-soft/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                                  >
                                    <Library className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    <span className="truncate">{ev.title ?? 'Evidence'}</span>
                                  </button>
                                )
                            )}
                          </div>
                        )}
                        <p className="noema-count pt-0.5 text-xs text-muted-foreground">
                          Recorded {timeAgo(d.createdAt)}
                        </p>
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="shrink-0"
                            aria-label={`Options for ${d.title}`}
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-48">
                          <DropdownMenuItem onClick={() => setStatusTarget(d)}>
                            <Pencil className="h-4 w-4" /> Change status
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setDecisionDialog({ open: true, supersede: d })}>
                            <GitBranch className="h-4 w-4" /> Supersede…
                          </DropdownMenuItem>
                          <DropdownMenuSeparatorLine />
                          <DropdownMenuItem
                            className="text-destructive focus:text-destructive"
                            onClick={() => setDeleteDecisionTarget(d)}
                          >
                            <Trash2 className="h-4 w-4" /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </article>
                </StaggerItem>
              ))}
            </Stagger>
          )}
        </TabsContent>

        {/* Documents */}
        <TabsContent value="documents" className="noema-view-in space-y-3">
          {documents.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No documents in this project"
              description="Draft briefs and reports here — manually or with an agent."
              action={{ label: 'New document', onClick: () => router.go('/app/documents') }}
            />
          ) : (
            <ul className="noema-panel overflow-hidden">
              {documents.map((doc) => (
                <li key={doc.id} className="border-b border-border/70 last:border-0">
                  <button
                    type="button"
                    onClick={() => router.go(`/app/documents/${doc.id}`)}
                    className={cn(
                      ROW_HOVER,
                      'flex w-full items-center gap-3 px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:px-5'
                    )}
                  >
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent transition-colors duration-200 group-hover:bg-brand-soft/70"
                      aria-hidden="true"
                    >
                      <FileText className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{doc.title}</span>
                    <span className="noema-chip shrink-0">{doc.docType}</span>
                    <span className="noema-count shrink-0 text-xs text-muted-foreground">
                      {timeAgo(doc.updatedAt)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>

        {/* Activity */}
        <TabsContent value="activity" className="noema-view-in space-y-3">
          {activity.length === 0 ? (
            <EmptyState
              icon={ActivityIcon}
              title="No activity yet"
              description="Actions in this project will appear here."
            />
          ) : (
            <ActivityList activity={activity} />
          )}
        </TabsContent>
      </Tabs>

      {/* Edit project dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-md">
          {editOpen && (
            <EditProjectForm
              project={project}
              submitting={patchMutation.isPending}
              onCancel={() => setEditOpen(false)}
              onSubmit={(payload) => patchMutation.mutate(payload)}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Delete project confirmation */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this project?</AlertDialogTitle>
            <AlertDialogDescription>
              Knowledge items, decisions and documents stay in your workspace but lose their
              project association. This cannot be undone.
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
              {deleteMutation.isPending ? 'Deleting…' : 'Delete project'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Record / supersede decision dialog */}
      <Dialog
        open={decisionDialog.open}
        onOpenChange={(open) => setDecisionDialog({ open, supersede: open ? decisionDialog.supersede : undefined })}
      >
        <DialogContent className="sm:max-w-lg">
          {decisionDialog.open && (
            <DecisionFormDialog
              projectId={project.id}
              supersede={decisionDialog.supersede}
              onCancel={() => setDecisionDialog({ open: false })}
              onCreated={() => {
                setDecisionDialog({ open: false })
                invalidate()
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Decision status dialog */}
      <Dialog open={!!statusTarget} onOpenChange={(open) => !open && setStatusTarget(null)}>
        <DialogContent className="sm:max-w-md">
          {statusTarget && (
            <DecisionStatusForm
              decision={statusTarget}
              submitting={decisionStatusMutation.isPending}
              onCancel={() => setStatusTarget(null)}
              onSubmit={(status) =>
                decisionStatusMutation.mutate({ decisionId: statusTarget.id, status })
              }
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Delete decision confirmation */}
      <AlertDialog
        open={!!deleteDecisionTarget}
        onOpenChange={(open) => !open && setDeleteDecisionTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this decision?</AlertDialogTitle>
            <AlertDialogDescription>
              “{deleteDecisionTarget?.title}” will be permanently removed from the decision log.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteDecisionMutation.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={deleteDecisionMutation.isPending}
              onClick={(e) => {
                e.preventDefault()
                if (deleteDecisionTarget) deleteDecisionMutation.mutate(deleteDecisionTarget.id)
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function DropdownMenuSeparatorLine() {
  return <span className="my-1 block h-px bg-border" aria-hidden="true" />
}

function ActivityList({
  activity,
}: {
  activity: { id: string; type: string; summary: string; actor: string; createdAt: string }[]
}) {
  const iconFor = (type: string) => {
    switch (type) {
      case 'capture':
        return Library
      case 'document':
        return FileText
      case 'agent':
        return Bot
      case 'decision':
        return Scale
      case 'team':
        return ActivityIcon
      case 'trash':
        return Trash2
      default:
        return ActivityIcon
    }
  }
  return (
    <ul className="noema-panel overflow-hidden">
      {activity.map((a) => {
        const Icon = iconFor(a.type)
        return (
          <li
            key={a.id}
            className="flex items-start gap-3 border-b border-border/70 px-4 py-3.5 last:border-0 sm:px-5"
          >
            <span
              className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-muted-foreground"
              aria-hidden="true"
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm leading-snug text-foreground">{a.summary}</p>
              <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <span className="truncate">{a.actor}</span>
                <span aria-hidden="true">·</span>
                <span className="noema-count">{timeAgo(a.createdAt)}</span>
              </p>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

function EditProjectForm({
  project,
  onSubmit,
  onCancel,
  submitting,
}: {
  project: ProjectDetailData['project']
  onSubmit: (payload: Record<string, unknown>) => void
  onCancel: () => void
  submitting: boolean
}) {
  const [name, setName] = useState(project.name)
  const [description, setDescription] = useState(project.description ?? '')
  const [color, setColor] = useState(project.color)
  const [status, setStatus] = useState(project.status)

  return (
    <>
      <DialogHeader>
        <DialogTitle>Edit project</DialogTitle>
        <DialogDescription>Update the project&apos;s details or status.</DialogDescription>
      </DialogHeader>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim() || submitting) return
          onSubmit({
            name: name.trim(),
            description: description.trim(),
            color,
            status,
          })
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="edit-project-name">Name</Label>
          <Input id="edit-project-name" className="noema-field" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        </div>
        <div className="space-y-2">
          <Label htmlFor="edit-project-description">Description</Label>
          <Textarea
            id="edit-project-description"
            className="noema-field"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="edit-project-status">Status</Label>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger id="edit-project-status" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="paused">Paused</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Color</legend>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Project color">
            {PROJECT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={color === c}
                aria-label={`Color ${c}`}
                onClick={() => setColor(c)}
                className={cn(
                  'noema-press flex h-8 w-8 items-center justify-center rounded-full border-2 transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                  color === c ? 'scale-110 border-foreground' : 'border-transparent hover:scale-105'
                )}
              >
                <span className="h-5 w-5 rounded-full" style={{ backgroundColor: c }} />
              </button>
            ))}
          </div>
        </fieldset>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" className="noema-press noema-ripple" disabled={!name.trim() || submitting}>
            Save changes
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}

function DecisionFormDialog({
  projectId,
  supersede,
  onCancel,
  onCreated,
}: {
  projectId: string
  supersede?: DecisionData
  onCancel: () => void
  onCreated: () => void
}) {
  const [title, setTitle] = useState(supersede ? `Update: ${supersede.title}` : '')
  const [context, setContext] = useState('')
  const [statement, setStatement] = useState('')
  const [alternatives, setAlternatives] = useState('')
  const [rationale, setRationale] = useState('')
  const [status, setStatus] = useState<'proposed' | 'accepted'>('accepted')
  const [submitting, setSubmitting] = useState(false)

  const submit = async () => {
    if (!title.trim() || !statement.trim() || submitting) return
    setSubmitting(true)
    try {
      await api(
        '/api/decisions',
        jsonBody({
          title: title.trim(),
          ...(context.trim() ? { context: context.trim() } : {}),
          statement: statement.trim(),
          ...(alternatives.trim() ? { alternatives: alternatives.trim() } : {}),
          ...(rationale.trim() ? { rationale: rationale.trim() } : {}),
          status,
          projectId,
          ...(supersede ? { supersedesId: supersede.id } : {}),
        })
      )
      toast.success(supersede ? 'Decision recorded — the previous one is superseded' : 'Decision recorded')
      onCreated()
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not record the decision.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{supersede ? 'Supersede decision' : 'Record decision'}</DialogTitle>
        <DialogDescription>
          {supersede
            ? `The new decision will replace “${supersede.title}”. The old one stays in the log as superseded.`
            : 'Capture what was decided, why, and what alternatives were considered.'}
        </DialogDescription>
      </DialogHeader>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="decision-title">Title</Label>
          <Input
            id="decision-title"
            className="noema-field"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Use PostgreSQL for the event store"
            required
            autoFocus
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="decision-context">Context</Label>
          <Input
            id="decision-context"
            className="noema-field"
            value={context}
            onChange={(e) => setContext(e.target.value)}
            placeholder="The situation that prompted this decision (optional)"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="decision-statement">Decision</Label>
          <Textarea
            id="decision-statement"
            className="noema-field"
            value={statement}
            onChange={(e) => setStatement(e.target.value)}
            placeholder="What exactly was decided"
            rows={3}
            required
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="decision-alternatives">Alternatives</Label>
            <Textarea
              id="decision-alternatives"
              className="noema-field"
              value={alternatives}
              onChange={(e) => setAlternatives(e.target.value)}
              placeholder="What else was considered (optional)"
              rows={2}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="decision-rationale">Rationale</Label>
            <Textarea
              id="decision-rationale"
              className="noema-field"
              value={rationale}
              onChange={(e) => setRationale(e.target.value)}
              placeholder="Why this option (optional)"
              rows={2}
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="decision-status">Status</Label>
          <Select value={status} onValueChange={(v) => setStatus(v as 'proposed' | 'accepted')}>
            <SelectTrigger id="decision-status" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="accepted">Accepted</SelectItem>
              <SelectItem value="proposed">Proposed</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={!title.trim() || !statement.trim() || submitting}>
            {supersede ? 'Record and supersede' : 'Record decision'}
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}

function DecisionStatusForm({
  decision,
  onSubmit,
  onCancel,
  submitting,
}: {
  decision: DecisionData
  onSubmit: (status: DecisionData['status']) => void
  onCancel: () => void
  submitting: boolean
}) {
  const [status, setStatus] = useState<DecisionData['status']>(decision.status)
  return (
    <>
      <DialogHeader>
        <DialogTitle>Change status</DialogTitle>
        <DialogDescription>Update the status of “{decision.title}”.</DialogDescription>
      </DialogHeader>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          onSubmit(status)
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="decision-new-status">Status</Label>
          <Select value={status} onValueChange={(v) => setStatus(v as DecisionData['status'])}>
            <SelectTrigger id="decision-new-status" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DECISION_STATUSES.map((s) => (
                <SelectItem key={s.value} value={s.value}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            Save
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}
