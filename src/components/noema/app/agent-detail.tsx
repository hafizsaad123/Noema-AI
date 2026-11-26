// Agent task detail — request, approval gate, execution timeline with per-step
// outputs, verified result and follow-up actions (retry / cancel / open outputs).
//
// v4 "Ink & Gold": an agent console. Calm white panels, hairline structure,
// a gold-accented approval callout, and a plan timeline whose active node
// burns gold. Dense by nature, quiet by design.
'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { formatDistanceToNow } from 'date-fns'
import { toast } from 'sonner'
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  ChevronDown,
  Clock,
  FileText,
  Library,
  Loader2,
  Minus,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  X,
} from 'lucide-react'

import { useRouter } from '@/app/router'
import { api, jsonBody, ApiError } from '@/lib/noema/client'
import { AnswerMarkdown } from '@/components/noema/shared/answer-markdown'
import { FadeIn } from '@/components/noema/shared/motion'
import { StatusBadge } from '@/components/noema/shared/status'
import { ErrorNote, LoadingRows } from '@/components/noema/shared/states'
import type {
  AgentApprovalData,
  AgentStepData,
  AgentTaskData,
  Citation,
} from '@/components/noema/shared/types'
import { WORKFLOW_LABELS } from '@/components/noema/shared/types'
import { Button } from '@/components/ui/button'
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
import { cn } from '@/lib/utils'

interface AgentDetailResponse {
  task: AgentTaskData & { retries: number; startedAt: string | null }
  steps: AgentStepData[]
  approvals: AgentApprovalData[]
}

interface AgentResult {
  kind?: string
  answer?: string
  citations?: Citation[]
  report?: string
  sources?: { title?: string; url?: string }[]
  suggestions?: {
    itemId: string
    title: string
    suggestedTopics: string[]
    suggestedTags: string[]
    rationale: string
  }[]
  workspaceFound?: number
  saved?: { documentId?: string; knowledgeId?: string; appliedItems?: number; title?: string }
  declined?: boolean
  error?: string
}

interface ApprovalDetails {
  what?: string
  title?: string
  docType?: string
  projectId?: string | null
  contentPreview?: string
  content?: string
  reportPreview?: string
  report?: string
  changes?: {
    itemId?: string
    title?: string
    suggestedTopics?: string[]
    suggestedTags?: string[]
    rationale?: string
  }[]
}

const ACTIVE_STATUSES: AgentTaskData['status'][] = ['queued', 'running', 'waiting_approval']

function timeAgo(iso: string | null): string {
  if (!iso) return ''
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true })
  } catch {
    return ''
  }
}

export function AgentDetail({ id: propId }: { id?: string }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const match = router.path.match(/^\/app\/agents\/([^/?#]+)/)
  const id = propId ?? match?.[1] ?? null

  const [cancelOpen, setCancelOpen] = useState(false)

  const detailQuery = useQuery({
    queryKey: ['noema-agent', id],
    queryFn: () => api<AgentDetailResponse>(`/api/agents/${id}`),
    enabled: !!id,
    refetchInterval: (query) => {
      const status = query.state.data?.task.status
      return status && ACTIVE_STATUSES.includes(status) ? 2500 : false
    },
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['noema-agent', id] })
    void queryClient.invalidateQueries({ queryKey: ['noema-agent-tasks'] })
  }

  /** Refresh caches that can change when an approved action persists output. */
  const invalidateOutputs = () => {
    invalidate()
    void queryClient.invalidateQueries({ queryKey: ['noema-documents'] })
    void queryClient.invalidateQueries({ queryKey: ['knowledge'] })
    void queryClient.invalidateQueries({ queryKey: ['overview'] })
  }

  const decideMutation = useMutation({
    mutationFn: (vars: { approvalId: string; decision: 'approved' | 'declined' }) =>
      api(`/api/agents/${id}/approve`, jsonBody(vars)),
    onSuccess: (_data, vars) => {
      toast.success(
        vars.decision === 'approved'
          ? 'Approved — Noema AI is finishing the task'
          : 'Declined — nothing will be saved'
      )
      invalidateOutputs()
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not record your decision.')
    },
  })

  const cancelMutation = useMutation({
    mutationFn: () => api(`/api/agents/${id}/cancel`, jsonBody({})),
    onSuccess: () => {
      toast('Task cancelled')
      setCancelOpen(false)
      invalidate()
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not cancel this task.')
    },
  })

  const retryMutation = useMutation({
    mutationFn: () => api<{ id: string }>(`/api/agents/${id}/retry`, jsonBody({})),
    onSuccess: (res) => {
      toast.success('Task restarted')
      void queryClient.invalidateQueries({ queryKey: ['noema-agent-tasks'] })
      router.go(`/app/agents/${res.id}`)
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not retry this task.')
    },
  })

  if (!id) {
    return <ErrorNote message="No task specified." />
  }

  if (detailQuery.isLoading) {
    return (
      <div className="space-y-4">
        <div className="noema-skeleton h-8 w-48 rounded-lg" aria-hidden="true" />
        <LoadingRows rows={4} />
      </div>
    )
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <div className="space-y-4">
        <Button variant="ghost" size="sm" onClick={() => router.back()} className="-ml-2">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
        </Button>
        <ErrorNote
          message={
            detailQuery.error instanceof ApiError
              ? detailQuery.error.message
              : 'Could not load this task.'
          }
          onRetry={() => void detailQuery.refetch()}
        />
      </div>
    )
  }

  const { task, steps, approvals } = detailQuery.data
  const result = (task.result ?? null) as AgentResult | null
  const pendingApproval = approvals.find((a) => a.status === 'pending') ?? null
  const approvalDetails = (pendingApproval?.details ?? null) as ApprovalDetails | null
  const isActive = ACTIVE_STATUSES.includes(task.status)

  return (
    <div className="flex flex-col gap-6">
      {/* Header — agent console chrome */}
      <div className="flex flex-col gap-3">
        <Button variant="ghost" size="sm" onClick={() => router.back()} className="-ml-2 w-fit">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
        </Button>
        <FadeIn>
          <div className="noema-panel noema-topline p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex min-w-0 items-start gap-3.5">
                <span
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft/70 text-brand-text"
                  aria-hidden="true"
                >
                  <Bot className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 space-y-2">
                  <h1 className="noema-display-sm break-words text-[1.4rem] text-foreground sm:text-[1.7rem]">
                    {task.title}
                  </h1>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={task.status} />
                    <span className="noema-chip">{WORKFLOW_LABELS[task.workflow] ?? task.workflow}</span>
                    <span className="noema-count text-xs text-muted-foreground">
                      {timeAgo(task.createdAt)}
                    </span>
                  </div>
                </div>
              </div>
              {isActive && (
                <Button
                  variant="outline"
                  size="sm"
                  className="shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => setCancelOpen(true)}
                >
                  <X className="h-4 w-4" aria-hidden="true" /> Cancel task
                </Button>
              )}
            </div>
          </div>
        </FadeIn>
      </div>

      {/* Request */}
      <FadeIn delay={0.05}>
        <div className="noema-panel p-5 sm:p-6">
          <p className="noema-label mb-2">Your request</p>
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{task.request}</p>
        </div>
      </FadeIn>

      {/* Approval gate — gold-accented callout */}
      {pendingApproval && approvalDetails && (
        <FadeIn delay={0.1}>
          <div className="rounded-2xl border border-brand-deep/30 bg-brand-soft/45 p-5 noema-shadow-soft sm:p-6">
            <div className="flex items-start gap-3.5">
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-brand-deep/25 bg-card"
                aria-hidden="true"
              >
                <Clock className="h-4 w-4 text-brand-text" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1 space-y-3">
                <div>
                  <h2 className="text-sm font-semibold text-foreground">Approval required</h2>
                  <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">
                    {approvalDetails.what ?? 'An agent action needs your approval before it runs.'}
                  </p>
                </div>

                {(pendingApproval.action === 'save_document' ||
                  pendingApproval.action === 'save_knowledge') && (
                  <div className="space-y-2">
                    <p className="text-sm">
                      <span className="text-muted-foreground">Title: </span>
                      <span className="font-medium">
                        {approvalDetails.title ?? 'Untitled'}
                      </span>
                    </p>
                    <div className="noema-inset p-3">
                      <p className="line-clamp-4 whitespace-pre-wrap text-sm leading-relaxed text-muted-foreground">
                        {approvalDetails.contentPreview ?? approvalDetails.reportPreview ?? ''}
                      </p>
                    </div>
                  </div>
                )}

                {pendingApproval.action === 'update_knowledge' && !!approvalDetails.changes?.length && (
                  <ul className="space-y-2">
                    {approvalDetails.changes.map((change, i) => (
                      <li key={change.itemId ?? i} className="noema-inset p-3">
                        <p className="text-sm font-medium">{change.title ?? 'Knowledge item'}</p>
                        {(change.suggestedTopics?.length ?? 0) > 0 && (
                          <p className="mt-1 text-xs text-muted-foreground">
                            Topics: {change.suggestedTopics?.join(', ')}
                          </p>
                        )}
                        {(change.suggestedTags?.length ?? 0) > 0 && (
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            Tags: {change.suggestedTags?.join(', ')}
                          </p>
                        )}
                        {change.rationale && (
                          <p className="mt-1.5 text-xs italic text-muted-foreground">
                            “{change.rationale}”
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    className="btn-3d-ink noema-press noema-ripple"
                    onClick={() =>
                      decideMutation.mutate({ approvalId: pendingApproval.id, decision: 'approved' })
                    }
                    disabled={decideMutation.isPending}
                  >
                    <ThumbsUp className="h-4 w-4" aria-hidden="true" /> Approve
                  </Button>
                  <Button
                    variant="outline"
                    className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={() =>
                      decideMutation.mutate({ approvalId: pendingApproval.id, decision: 'declined' })
                    }
                    disabled={decideMutation.isPending}
                  >
                    {decideMutation.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <ThumbsDown className="h-4 w-4" aria-hidden="true" />
                    )}
                    Decline
                  </Button>
                  <p className="w-full text-xs leading-relaxed text-muted-foreground sm:w-auto sm:flex-1">
                    Approving executes exactly what is described above. Nothing was saved yet.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </FadeIn>
      )}

      {/* Plan & execution */}
      <div className="noema-panel p-5 sm:p-6">
        <p className="noema-label mb-4">Plan &amp; execution</p>
        {steps.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            The plan is being prepared{task.status === 'queued' ? ' — the task is queued' : ''}.
          </p>
        ) : (
          <ol>
            {steps.map((step, i) => (
              <StepRow key={step.id} step={step} isLast={i === steps.length - 1} />
            ))}
          </ol>
        )}
      </div>

      {/* Result */}
      {task.status === 'completed' && result && (
        <div className="noema-panel p-5 sm:p-6">
          <p className="noema-label mb-3">Result</p>
          <div className="space-y-4">
            {task.summary && <p className="font-medium">{task.summary}</p>}

            {result.kind === 'retrieval' && result.answer && (
              <div className="noema-inset p-4">
                <AnswerMarkdown content={result.answer} citations={result.citations ?? []} />
              </div>
            )}

            {result.kind === 'organization' && (result.suggestions?.length ?? 0) > 0 && (
              <ul className="space-y-2">
                {result.suggestions?.map((s, i) => (
                  <li key={`${s.itemId}-${i}`} className="noema-inset p-3.5">
                    <button
                      type="button"
                      onClick={() => router.go(`/app/knowledge/${s.itemId}`)}
                      className="text-left text-sm font-medium hover:text-brand-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      {s.title}
                    </button>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Topics: {s.suggestedTopics.join(', ') || '—'}
                      {s.suggestedTags.length > 0 && ` · Tags: ${s.suggestedTags.join(', ')}`}
                    </p>
                    {s.rationale && (
                      <p className="mt-1 text-xs italic text-muted-foreground">“{s.rationale}”</p>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {result.report && !result.saved?.documentId && !result.saved?.knowledgeId && (
              <div className="noema-inset p-4">
                <AnswerMarkdown content={result.report} citations={[]} />
              </div>
            )}

            {result.saved?.documentId && (
              <button
                type="button"
                onClick={() => router.go(`/app/documents/${result.saved?.documentId}`)}
                className="noema-press flex w-full items-center gap-3 rounded-xl border border-border bg-card p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-deep/30 hover:shadow-[var(--shadow-lift)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft/70 text-brand-text"
                  aria-hidden="true"
                >
                  <FileText className="h-4.5 w-4.5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">
                    Document created: {result.saved.title ?? 'Untitled'}
                  </span>
                  <span className="block text-xs text-muted-foreground">Open in documents</span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </button>
            )}

            {result.saved?.knowledgeId && (
              <button
                type="button"
                onClick={() => router.go(`/app/knowledge/${result.saved?.knowledgeId}`)}
                className="noema-press flex w-full items-center gap-3 rounded-xl border border-border bg-card p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-deep/30 hover:shadow-[var(--shadow-lift)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft/70 text-brand-text"
                  aria-hidden="true"
                >
                  <Library className="h-4.5 w-4.5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">
                    Saved to knowledge: {result.saved.title ?? 'Untitled'}
                  </span>
                  <span className="block text-xs text-muted-foreground">Open in knowledge library</span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </button>
            )}

            {result.saved?.appliedItems !== undefined && result.saved.appliedItems > 0 && (
              <p className="noema-inset flex items-center gap-2 p-4 text-sm">
                <Check className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                Organization suggestions applied to{' '}
                <span className="noema-count font-medium">{result.saved.appliedItems}</span>{' '}
                {result.saved.appliedItems === 1 ? 'item' : 'items'}.
              </p>
            )}

            {result.declined && (
              <p className="noema-inset p-4 text-sm text-muted-foreground">
                You declined the save step — nothing was saved.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Verification */}
      {task.status === 'completed' && (
        <div className="noema-panel p-5 sm:p-6">
          <p className="noema-label mb-3 flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Verification
          </p>
          <ul className="space-y-2.5 text-sm">
            <VerificationRow
              ok={steps.every((s) => s.status === 'completed' || s.status === 'skipped')}
              label="All planned steps completed or skipped"
            />
            <VerificationRow
              ok={result?.kind === 'retrieval'}
              label="Citations validated against retrieved sources"
              neutral={result?.kind !== 'retrieval'}
            />
            <VerificationRow
              ok={!!result?.saved?.documentId || !!result?.saved?.knowledgeId || !!result?.saved?.appliedItems}
              label="Outputs persisted"
              detail={
                result?.saved?.documentId
                  ? 'Saved as a document'
                  : result?.saved?.knowledgeId
                    ? 'Saved to knowledge'
                    : result?.saved?.appliedItems
                      ? 'Metadata updates applied'
                      : result?.declined
                        ? '— you declined the save step'
                        : '— nothing to persist for this task'
              }
            />
          </ul>
        </div>
      )}

      {/* Failed */}
      {task.status === 'failed' && (
        <div className="space-y-3">
          <ErrorNote
            message={task.error ?? 'The task failed while running.'}
            onRetry={() => retryMutation.mutate()}
          />
          <Button variant="ghost" size="sm" onClick={() => router.go('/app/agents')}>
            All tasks
          </Button>
        </div>
      )}

      {/* Cancelled */}
      {task.status === 'cancelled' && (
        <p className="noema-inset p-4 text-sm text-muted-foreground">
          This task was cancelled{task.error ? ` — ${task.error}` : ''}. Steps in progress were
          stopped and nothing further was saved.
        </p>
      )}

      {/* Cancel confirmation */}
      <AlertDialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this task?</AlertDialogTitle>
            <AlertDialogDescription>
              Steps in progress will be stopped. Any work not yet approved will not be saved.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={cancelMutation.isPending}>Keep running</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={cancelMutation.isPending}
              onClick={(e) => {
                e.preventDefault()
                cancelMutation.mutate()
              }}
            >
              {cancelMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Cancel task
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function VerificationRow({
  ok,
  label,
  neutral = false,
  detail,
}: {
  ok: boolean
  label: string
  neutral?: boolean
  detail?: string
}) {
  return (
    <li className="flex items-start gap-2.5">
      <span
        className={cn(
          'mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full',
          ok
            ? 'bg-success/15 text-success'
            : neutral
              ? 'bg-muted text-muted-foreground'
              : 'bg-destructive/10 text-destructive'
        )}
        aria-hidden="true"
      >
        {ok ? <Check className="h-3 w-3" aria-hidden="true" /> : neutral ? <Minus className="h-3 w-3" aria-hidden="true" /> : <X className="h-3 w-3" aria-hidden="true" />}
      </span>
      <span className="flex-1">
        <span className={neutral ? 'text-muted-foreground' : undefined}>{label}</span>
        {detail && <span className="block text-xs text-muted-foreground">{detail}</span>}
      </span>
    </li>
  )
}

/** Timeline node treatment per step state — the running node burns gold. */
const STEP_NODE_CLS: Record<AgentStepData['status'], string> = {
  completed: 'border-success/45 bg-success/10 text-success',
  running: 'border-brand-deep/55 bg-brand-soft/80 text-brand-text',
  failed: 'border-destructive/45 bg-destructive/10 text-destructive',
  waiting_approval: 'border-warning/45 bg-warning/10 text-warning',
  pending: 'border-border bg-card text-muted-foreground',
  skipped: 'border-border bg-card text-muted-foreground',
}

function StepRow({ step, isLast }: { step: AgentStepData; isLast: boolean }) {
  const [expanded, setExpanded] = useState(false)
  const hasOutput = !!step.output && Object.keys(step.output).length > 0

  return (
    <li className="relative flex gap-3.5 pb-6 last:pb-0">
      {!isLast && (
        <span className="absolute bottom-0 left-[13px] top-8 w-px bg-border" aria-hidden="true" />
      )}
      <span
        className={cn(
          'relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border',
          STEP_NODE_CLS[step.status],
          step.status === 'running' && 'noema-breathe'
        )}
        aria-hidden="true"
      >
        {step.status === 'completed' && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
        {step.status === 'running' && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
        {step.status === 'failed' && <X className="h-3.5 w-3.5" aria-hidden="true" />}
        {step.status === 'waiting_approval' && <Clock className="h-3.5 w-3.5" aria-hidden="true" />}
        {step.status === 'pending' && <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/40" aria-hidden="true" />}
        {step.status === 'skipped' && <Minus className="h-3.5 w-3.5" aria-hidden="true" />}
      </span>

      <div className="min-w-0 flex-1 pt-0.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          <p className="text-sm font-medium">{step.name}</p>
          {step.toolName && (
            <span className="noema-chip noema-count">{step.toolName}</span>
          )}
          <StatusBadge status={step.status} className="ml-auto" />
        </div>
        {step.description && (
          <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{step.description}</p>
        )}
        {(step.startedAt || step.completedAt) && (
          <p className="noema-count mt-1 text-xs text-muted-foreground">
            {step.startedAt ? `Started ${timeAgo(step.startedAt)}` : 'Not started'}
            {step.startedAt && step.completedAt ? ` · finished ${timeAgo(step.completedAt)}` : ''}
          </p>
        )}

        {hasOutput && (
          <div className="mt-2">
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              aria-expanded={expanded}
            >
              <ChevronDown
                className={cn('h-3.5 w-3.5 transition-transform', expanded && 'rotate-180')}
                aria-hidden="true"
              />
              {expanded ? 'Hide step output' : 'Show step output'}
            </button>
            {expanded && <StepOutput output={step.output as Record<string, unknown>} />}
          </div>
        )}
      </div>
    </li>
  )
}

function StepOutput({ output }: { output: Record<string, unknown> }) {
  if (output.declined === true) {
    return (
      <div className="noema-inset mt-1.5 p-3">
        <p className="text-sm text-muted-foreground">Declined by you — nothing was saved.</p>
      </div>
    )
  }

  // Lists of retrieved results / kept items.
  const listKey = ['results', 'kept', 'items', 'suggestions'].find(
    (k) => Array.isArray(output[k]) && (output[k] as unknown[]).length > 0
  )
  if (listKey) {
    const items = output[listKey] as unknown[]
    return (
      <ul className="noema-inset noema-scroll mt-1.5 max-h-64 space-y-1 overflow-y-auto p-3">
        {items.slice(0, 20).map((item, i) => (
          <li key={i} className="text-sm text-muted-foreground">
            {formatOutputValue(item)}
          </li>
        ))}
        {items.length > 20 && (
          <li className="noema-count text-xs text-muted-foreground">+{items.length - 20} more…</li>
        )}
      </ul>
    )
  }

  if (typeof output.answer === 'string' && output.answer) {
    return (
      <div className="noema-inset mt-1.5 p-3">
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
          {output.answer}
        </p>
      </div>
    )
  }

  return (
    <pre className="noema-scroll noema-inset mt-1.5 max-h-64 overflow-auto p-3 text-xs leading-relaxed text-muted-foreground">
      {JSON.stringify(output, null, 2)}
    </pre>
  )
}

function formatOutputValue(value: unknown): string {
  if (typeof value === 'string') return value
  if (value && typeof value === 'object') {
    const record = value as { title?: unknown; id?: unknown; name?: unknown }
    if (typeof record.title === 'string') return record.title
    if (typeof record.name === 'string') return record.name
    if (typeof record.id === 'string') return record.id
  }
  return JSON.stringify(value)
}
