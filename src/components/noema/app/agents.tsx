// Agents — delegate work to Noema. Task composer, capability explainer,
// and a filterable list of agent tasks with live step progress.
//
// v4 "Ink & Gold": the automation gallery. Gold-tinted Bot tiles, quiet
// white cards, gold progress threads and staggered entrances.
'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { formatDistanceToNow } from 'date-fns'
import { toast } from 'sonner'
import {
  ArrowRight,
  Bot,
  ChevronRight,
  Loader2,
  Play,
  ShieldCheck,
} from 'lucide-react'

import { useRouter } from '@/app/router'
import { api, jsonBody, ApiError } from '@/lib/noema/client'
import { Stagger, StaggerItem, HoverGlow } from '@/components/noema/shared/motion'
import { PageHeader } from '@/components/noema/shared/page'
import { StatusBadge } from '@/components/noema/shared/status'
import { EmptyState, ErrorNote, LoadingRows } from '@/components/noema/shared/states'
import type { AgentTaskData, ProjectSummary } from '@/components/noema/shared/types'
import { WORKFLOW_LABELS } from '@/components/noema/shared/types'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'

interface AgentTaskRow {
  id: string
  title: string
  request: string
  workflow: string
  status: AgentTaskData['status']
  summary: string | null
  error: string | null
  projectId: string | null
  createdAt: string
  completedAt: string | null
  stepStates: { id: string; name: string; status: string }[]
}

const ACTIVE_STATUSES: AgentTaskData['status'][] = ['queued', 'running', 'waiting_approval']

type TaskFilter = 'all' | 'active' | 'completed' | 'failed'

const FILTERS: { value: TaskFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
  { value: 'failed', label: 'Failed' },
]

function timeAgo(iso: string): string {
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true })
  } catch {
    return ''
  }
}

export function AgentsView() {
  const router = useRouter()
  const queryClient = useQueryClient()

  const [request, setRequest] = useState(() => router.query.get('request') ?? '')
  const [workflow, setWorkflow] = useState<string>('auto')
  const [projectId, setProjectId] = useState<string>('none')
  const [filter, setFilter] = useState<TaskFilter>('all')
  const [infoOpen, setInfoOpen] = useState(true)

  const projectsQuery = useQuery({
    queryKey: ['noema-projects'],
    queryFn: () => api<{ projects: ProjectSummary[] }>('/api/projects'),
  })

  const tasksQuery = useQuery({
    queryKey: ['noema-agent-tasks'],
    queryFn: () => api<{ tasks: AgentTaskRow[] }>('/api/agents'),
    refetchInterval: (query) =>
      query.state.data?.tasks.some((t) => ACTIVE_STATUSES.includes(t.status)) ? 5000 : false,
  })

  const startMutation = useMutation({
    mutationFn: (payload: { request: string; projectId?: string; workflow?: string }) =>
      api<{ id: string }>('/api/agents', jsonBody(payload)),
    onSuccess: (res) => {
      toast.success('Task started')
      void queryClient.invalidateQueries({ queryKey: ['noema-agent-tasks'] })
      router.go(`/app/agents/${res.id}`)
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not start the task.')
    },
  })

  const submitTask = () => {
    const text = request.trim()
    if (!text || startMutation.isPending) return
    startMutation.mutate({
      request: text,
      ...(projectId !== 'none' ? { projectId } : {}),
      ...(workflow !== 'auto' ? { workflow } : {}),
    })
  }

  const tasks = tasksQuery.data?.tasks ?? []
  const filtered = tasks.filter((t) =>
    filter === 'all'
      ? true
      : filter === 'active'
        ? ACTIVE_STATUSES.includes(t.status)
        : filter === 'completed'
          ? t.status === 'completed'
          : t.status === 'failed'
  )

  const counts: Record<TaskFilter, number> = {
    all: tasks.length,
    active: tasks.filter((t) => ACTIVE_STATUSES.includes(t.status)).length,
    completed: tasks.filter((t) => t.status === 'completed').length,
    failed: tasks.filter((t) => t.status === 'failed').length,
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        className="mb-0"
        eyebrow="Intelligence"
        title="Agents"
        description="Delegate work, keep oversight."
      />

      {/* Task composer */}
      <section className="noema-panel noema-topline p-5 sm:p-6" aria-label="Delegate work">
        <p className="noema-label">Delegate work</p>
        <form
          className="mt-3 space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            submitTask()
          }}
        >
          <Textarea
            value={request}
            onChange={(e) => setRequest(e.target.value)}
            rows={3}
            placeholder="Describe the outcome you want… e.g. “Research the EU AI Act timeline and save a report” or “Organize my recent notes with topics and tags”"
            aria-label="Describe the outcome you want"
            className="noema-inset noema-field min-h-[88px] resize-y px-3.5 py-3 text-sm leading-6"
          />
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2">
              <Label htmlFor="agent-workflow" className="sr-only">
                Workflow
              </Label>
              <Select value={workflow} onValueChange={setWorkflow}>
                <SelectTrigger id="agent-workflow" size="sm" className="w-[190px]" aria-label="Workflow">
                  <SelectValue placeholder="Auto-detect" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Auto-detect</SelectItem>
                  <SelectItem value="retrieval">Knowledge retrieval</SelectItem>
                  <SelectItem value="research">Research</SelectItem>
                  <SelectItem value="organization">Organization</SelectItem>
                  <SelectItem value="document">Document creation</SelectItem>
                  <SelectItem value="project-intelligence">Project intelligence</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-2">
              <Label htmlFor="agent-project" className="sr-only">
                Project
              </Label>
              <Select value={projectId} onValueChange={setProjectId}>
                <SelectTrigger id="agent-project" size="sm" className="w-[170px]" aria-label="Project scope">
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
            <Button
              type="submit"
              className="btn-3d-ink noema-press noema-ripple sm:ml-auto"
              disabled={!request.trim() || startMutation.isPending}
            >
              {startMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4" aria-hidden="true" />
              )}
              Start task
            </Button>
          </div>
        </form>
      </section>

      {/* What agents can do — collapsible info card */}
      <Collapsible open={infoOpen} onOpenChange={setInfoOpen}>
        <div className="noema-panel overflow-hidden">
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="flex w-full items-center gap-2.5 px-5 py-4 text-left transition-colors duration-150 hover:bg-accent/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:px-6"
              aria-expanded={infoOpen}
            >
              <ShieldCheck className="h-4 w-4 shrink-0 text-brand-text" aria-hidden="true" />
              <span className="flex-1 text-sm font-medium">What agents can do — and their boundaries</span>
              <ChevronRight
                className={cn(
                  'h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200',
                  infoOpen && 'rotate-90'
                )}
                aria-hidden="true"
              />
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="grid gap-6 border-t border-border px-5 py-5 sm:grid-cols-2 sm:px-6">
              <div>
                <p className="noema-label mb-3">Capabilities</p>
                <ul className="space-y-2 text-sm text-muted-foreground">
                  <li className="flex gap-2">
                    <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-brand-deep" aria-hidden="true" />
                    Search your knowledge and answer with citations
                  </li>
                  <li className="flex gap-2">
                    <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-brand-deep" aria-hidden="true" />
                    Research topics on the web and save structured reports
                  </li>
                  <li className="flex gap-2">
                    <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-brand-deep" aria-hidden="true" />
                    Suggest organization improvements for recent items
                  </li>
                  <li className="flex gap-2">
                    <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-brand-deep" aria-hidden="true" />
                    Draft grounded documents from your knowledge
                  </li>
                  <li className="flex gap-2">
                    <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-brand-deep" aria-hidden="true" />
                    Summarize the current state of a project
                  </li>
                </ul>
              </div>
              <div>
                <p className="noema-label mb-3">Boundaries</p>
                <ul className="space-y-2 text-sm text-muted-foreground">
                  <li className="flex gap-2">
                    <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-foreground/40" aria-hidden="true" />
                    Agents only use an allowlisted set of tools
                  </li>
                  <li className="flex gap-2">
                    <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-foreground/40" aria-hidden="true" />
                    Consequential actions — like saving documents — wait for your approval
                  </li>
                  <li className="flex gap-2">
                    <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-foreground/40" aria-hidden="true" />
                    Nothing is sent or saved externally without your review
                  </li>
                </ul>
              </div>
            </div>
          </CollapsibleContent>
        </div>
      </Collapsible>

      {/* Filters */}
      <div className="flex items-center justify-between gap-3">
        <Tabs value={filter} onValueChange={(v) => setFilter(v as TaskFilter)}>
          <TabsList className="noema-seg h-auto w-full justify-start overflow-x-auto noema-scroll sm:w-auto">
            {FILTERS.map((f) => (
              <TabsTrigger
                key={f.value}
                value={f.value}
                className="h-auto shrink-0 gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[0_1px_2px_rgba(22,22,29,0.1),0_2px_6px_-2px_rgba(22,22,29,0.08)]"
              >
                {f.label}
                {counts[f.value] > 0 && (
                  <span className="noema-count text-xs text-muted-foreground">
                    {counts[f.value]}
                  </span>
                )}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      {/* Task list */}
      {tasksQuery.isLoading ? (
        <LoadingRows rows={4} />
      ) : tasksQuery.isError ? (
        <ErrorNote message="Could not load agent tasks." onRetry={() => void tasksQuery.refetch()} />
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={Bot}
          title="No agent tasks yet"
          description="Describe an outcome above — Noema AI plans, executes and verifies the work."
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={`No ${filter} tasks`}
          description={
            filter === 'active'
              ? 'Nothing is running right now. Start a task above.'
              : 'Try a different filter to see other tasks.'
          }
        />
      ) : (
        <Stagger as="ul" className="space-y-3" gap={0.05}>
          {filtered.map((t) => {
            const totalSteps = t.stepStates.length
            const doneSteps =
              t.stepStates.filter((s) => s.status === 'completed' || s.status === 'skipped').length
            const pct = totalSteps > 0 ? Math.round((doneSteps / totalSteps) * 100) : 0
            const dotColor =
              t.status === 'completed'
                ? 'var(--success)'
                : t.status === 'failed' || t.status === 'cancelled'
                  ? 'var(--destructive)'
                  : 'var(--brand)'
            return (
              <StaggerItem as="li" key={t.id}>
                <HoverGlow as="article" className="noema-sheen">
                  <button
                    type="button"
                    onClick={() => router.go(`/app/agents/${t.id}`)}
                    className="flex w-full flex-col gap-3 rounded-2xl p-4 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:flex-row sm:items-center sm:gap-4 sm:p-5"
                  >
                    <span className="flex min-w-0 flex-1 items-start gap-3.5">
                      <span
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft/70 text-brand-text transition-transform duration-300 group-hover:scale-105"
                        aria-hidden="true"
                      >
                        <Bot className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="noema-label">
                            {WORKFLOW_LABELS[t.workflow] ?? t.workflow}
                          </span>
                          <span
                            className={cn(
                              'noema-dot',
                              t.status === 'running' && 'noema-breathe'
                            )}
                            style={{ backgroundColor: dotColor }}
                            aria-hidden="true"
                          />
                        </span>
                        <span className="mt-1 block truncate text-sm font-semibold tracking-[-0.01em] text-foreground sm:text-[15px]">
                          {t.title}
                        </span>
                        <span className="mt-0.5 block truncate text-xs leading-relaxed text-muted-foreground">
                          {t.request}
                        </span>
                        {totalSteps > 0 && (
                          <span className="mt-2.5 flex items-center gap-2.5">
                            <span
                              className="noema-progress block min-w-0 flex-1"
                              role="progressbar"
                              aria-valuenow={pct}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-label={`Step progress ${pct}%`}
                            >
                              <span
                                className="noema-progress-bar block"
                                style={{ width: `${pct}%` }}
                              />
                            </span>
                            <span className="noema-count shrink-0 text-xs font-medium text-muted-foreground">
                              {pct}%
                            </span>
                          </span>
                        )}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2">
                      <StepDots steps={t.stepStates} />
                      <StatusBadge status={t.status} />
                      <span className="noema-count whitespace-nowrap text-xs text-muted-foreground">
                        {timeAgo(t.createdAt)}
                      </span>
                      <ArrowRight
                        className="hidden h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5 sm:block"
                        aria-hidden="true"
                      />
                    </span>
                  </button>
                </HoverGlow>
              </StaggerItem>
            )
          })}
        </Stagger>
      )}
    </div>
  )
}

function StepDots({ steps }: { steps: { id: string; name: string; status: string }[] }) {
  if (!steps.length) return null
  return (
    <div className="flex items-center gap-1" role="img" aria-label={`${steps.length} planned steps`}>
      {steps.map((s) => (
        <span
          key={s.id}
          title={`${s.name} — ${s.status.replace('_', ' ')}`}
          className={cn(
            'h-1.5 w-1.5 rounded-full',
            s.status === 'completed' && 'bg-success',
            s.status === 'running' && 'noema-pulse bg-brand-deep',
            s.status === 'failed' && 'bg-destructive',
            s.status === 'waiting_approval' && 'bg-warning',
            (s.status === 'pending' || s.status === 'skipped') && 'bg-muted-foreground/30'
          )}
        />
      ))}
    </div>
  )
}
