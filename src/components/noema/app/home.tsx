// Workspace home — greeting, ask bar, quick actions, stats and recent activity.
'use client'

import { useState } from 'react'
import { useRouter } from '@/app/router'
import { useSessionStore } from '@/app/session-store'
import { api, jsonBody } from '@/lib/noema/client'
import { useQuery } from '@tanstack/react-query'
import { ContentTypeIcon, StatusBadge, TYPE_LABELS } from '@/components/noema/shared/status'
import { ErrorNote, LoadingRows, SkeletonBlock } from '@/components/noema/shared/states'
import { AnimatedNumber, Reveal, Stagger, StaggerItem, WordReveal } from '@/components/noema/shared/motion'
import { StatTile } from '@/components/noema/shared/page'
import { WORKFLOW_LABELS } from '@/components/noema/shared/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toast } from 'sonner'
import { formatDistanceToNow } from 'date-fns'
import type { LucideIcon } from 'lucide-react'
import {
  ArrowRight,
  Bot,
  FilePlus2,
  FileText,
  FolderKanban,
  Library,
  Loader2,
  MessageSquareText,
  Pencil,
  Plus,
  Scale,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Users,
} from 'lucide-react'

function timeAgo(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return formatDistanceToNow(d, { addSuffix: true })
}

interface OverviewData {
  recentKnowledge: {
    id: string
    title: string
    contentType: string
    status: string
    summary: string | null
    project: { id: string; name: string; color: string } | null
    createdAt: string
  }[]
  recentProjects: { id: string; name: string; color: string; status: string; knowledgeCount: number }[]
  activeTasks: { id: string; title: string; status: string; workflow: string; createdAt: string }[]
  processing: { id: string; title: string; status: string; progress: number }[]
  activity: { id: string; type: string; summary: string; actor: string; createdAt: string }[]
  stats: { knowledge: number; ready: number; projects: number; agentTasks: number; documents: number; decisions: number }
}

const ACTIVITY_ICONS: Record<string, LucideIcon> = {
  capture: Plus,
  processing: Loader2,
  agent: Bot,
  document: FileText,
  team: Users,
  decision: Scale,
  edit: Pencil,
  trash: Trash2,
  search: Search,
}

function activityIcon(type: string): LucideIcon {
  return ACTIVITY_ICONS[type] ?? MessageSquareText
}

export function WorkspaceHome() {
  const router = useRouter()
  const { session, refresh } = useSessionStore()
  const [question, setQuestion] = useState('')
  const [skipping, setSkipping] = useState(false)

  const workspaceId = session?.activeWorkspaceId ?? ''
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['overview', workspaceId],
    queryFn: () =>
      api<OverviewData>(
        `/api/overview${workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : ''}`
      ),
    refetchInterval: (query) => {
      const d = query.state.data
      if (!d) return false
      const busy =
        d.processing.length > 0 ||
        d.activeTasks.some((t) => t.status === 'queued' || t.status === 'running' || t.status === 'waiting_approval')
      return busy ? 3000 : false
    },
  })

  const skipOnboarding = async () => {
    setSkipping(true)
    try {
      await api('/api/onboarding', jsonBody({ skipped: true }))
      await refresh()
      toast.success('You can finish setup anytime')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not skip setup')
    } finally {
      setSkipping(false)
    }
  }

  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const displayName = session?.user.name || session?.user.email || 'there'
  const firstName = displayName.split(' ')[0].split('@')[0] || displayName
  const dateLine = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  })

  const ask = () => {
    const q = question.trim()
    router.go(q ? `/app/ask?q=${encodeURIComponent(q)}` : '/app/ask')
  }

  const quickActions: { label: string; description: string; icon: LucideIcon; path: string }[] = [
    { label: 'New note', description: 'Capture a thought', icon: FilePlus2, path: '/app/knowledge/new' },
    { label: 'Save a web page', description: 'Clip an article', icon: MessageSquareText, path: '/app/knowledge/new?tab=url' },
    { label: 'Upload files', description: 'Documents & images', icon: Upload, path: '/app/knowledge/new?tab=upload' },
    { label: 'Delegate a task', description: 'Let an agent work', icon: Bot, path: '/app/agents' },
  ]

  const isEmptyLibrary = data !== undefined && data.stats.knowledge === 0

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Greeting */}
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-[-0.02em] sm:text-3xl">
          <WordReveal text={`${greeting}, ${firstName}`} />
        </h1>
        <p className="text-sm text-muted-foreground">{dateLine}</p>
      </div>

      {/* Onboarding banner */}
      {session && !session.user.onboarded && (
        <div className="flex flex-col gap-3 rounded-xl border border-primary/20 bg-brand-soft/60 p-4 noema-shadow-soft sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-brand-text" aria-hidden="true" />
            <div>
              <p className="text-sm font-medium">Welcome to Noema AI</p>
              <p className="text-xs text-muted-foreground">Finish setup or start exploring — your call.</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button size="sm" onClick={() => router.go('/app/onboarding')}>
              Set up your workspace
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void skipOnboarding()} disabled={skipping}>
              Skip
            </Button>
          </div>
        </div>
      )}

      {/* Ask bar — prominent white panel with a gradient submit */}
      <div>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            ask()
          }}
          className="noema-field flex items-center gap-2 rounded-xl border border-border bg-card p-2 noema-shadow-soft"
        >
          <div className="relative min-w-0 flex-1">
            <MessageSquareText
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask Noema AI anything about your knowledge…"
              aria-label="Ask Noema AI a question"
              className="h-9 border-0 bg-transparent pl-10 shadow-none focus-visible:border-transparent focus-visible:ring-0 dark:bg-transparent"
            />
          </div>
          <Button
            type="submit"
            className="noema-press noema-ripple h-9 shrink-0 bg-[image:var(--brand-gradient)] px-4 shadow-xs hover:opacity-90"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Ask
          </Button>
        </form>
        <p className="mt-2 px-1 text-xs text-muted-foreground">
          Grounded answers with citations from your workspace.
        </p>
      </div>

      {/* Quick actions */}
      <Stagger className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" gap={0.06}>
        {quickActions.map((action) => (
          <StaggerItem key={action.label} className="h-full">
            <a
              href={`#${action.path}`}
              className="noema-card noema-sheen noema-press group flex h-full items-start gap-3 p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent transition-all duration-300 group-hover:scale-110 group-hover:bg-brand-soft/70"
                aria-hidden="true"
              >
                <action.icon className="h-4 w-4 text-foreground transition-colors duration-300 group-hover:text-brand-text" />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium">{action.label}</span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{action.description}</span>
              </span>
            </a>
          </StaggerItem>
        ))}
      </Stagger>

      {/* Error state */}
      {isError && <ErrorNote message={error instanceof Error ? error.message : 'Could not load overview'} onRetry={() => void refetch()} />}

      {/* Stats */}
      {isLoading || !data ? (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="rounded-xl border border-border bg-card p-4 noema-shadow-soft sm:p-5">
              <div className="flex items-center justify-between">
                <SkeletonBlock className="h-3 w-20" />
                <SkeletonBlock className="h-8 w-8 rounded-lg" />
              </div>
              <SkeletonBlock className="mt-3 h-7 w-12" />
              <SkeletonBlock className="mt-2.5 h-3 w-16" />
            </div>
          ))}
        </div>
      ) : (
        <Stagger className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" gap={0.07}>
          {[
            {
              icon: Library,
              label: 'Knowledge items',
              value: data.stats.knowledge,
              hint: `${data.stats.ready} ready`,
            },
            { icon: FolderKanban, label: 'Projects', value: data.stats.projects, hint: 'Your workstreams' },
            { icon: Bot, label: 'Agent tasks', value: data.stats.agentTasks, hint: 'Delegated to agents' },
            { icon: FileText, label: 'Documents', value: data.stats.documents, hint: 'Structured documents' },
          ].map((stat) => (
            <StaggerItem key={stat.label} className="h-full">
              <StatTile
                className="h-full"
                label={stat.label}
                icon={<stat.icon className="h-4 w-4" aria-hidden="true" />}
                value={<AnimatedNumber value={stat.value} />}
                hint={stat.hint}
              />
            </StaggerItem>
          ))}
        </Stagger>
      )}

      {/* Main grid */}
      <div className="grid gap-5 lg:grid-cols-3 lg:gap-6">
        {/* Left column */}
        <div className="min-w-0 space-y-5 sm:space-y-6 lg:col-span-2">
          {isLoading || !data ? (
            <LoadingRows rows={4} />
          ) : isEmptyLibrary ? (
            <div className="noema-panel p-6 sm:p-8">
              <div className="flex flex-col items-start gap-6">
                <div>
                  <h2 className="text-lg font-semibold tracking-[-0.015em]">Three ways to begin</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Add your first knowledge — Noema AI will index it, summarize it, and make it answerable.
                  </p>
                </div>
                <div className="grid w-full gap-3 sm:gap-4 sm:grid-cols-3">
                  {[
                    {
                      icon: FilePlus2,
                      title: 'Add a note',
                      description: 'Capture a thought in seconds.',
                      path: '/app/knowledge/new',
                    },
                    {
                      icon: Upload,
                      title: 'Upload a document',
                      description: 'Files are extracted and summarized.',
                      path: '/app/knowledge/new?tab=upload',
                    },
                    {
                      icon: MessageSquareText,
                      title: 'Ask a question',
                      description: 'Grounded answers with citations.',
                      path: '/app/ask',
                    },
                  ].map((c, i) => (
                    <a
                      key={c.title}
                      href={`#${c.path}`}
                      className="noema-card noema-sheen group flex flex-col gap-2.5 p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="flex items-center justify-between">
                        <span
                          className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent transition-all duration-300 group-hover:scale-110 group-hover:bg-brand-soft/70"
                          aria-hidden="true"
                        >
                          <c.icon className="h-4 w-4 text-foreground transition-colors duration-300 group-hover:text-brand-text" />
                        </span>
                        <span className="noema-label">{`0${i + 1}`}</span>
                      </span>
                      <span className="text-sm font-medium">{c.title}</span>
                      <span className="text-xs text-muted-foreground">{c.description}</span>
                    </a>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Recent knowledge */}
              <Reveal>
              <div className="noema-panel overflow-hidden">
                <div className="flex items-center justify-between border-b border-border/70 px-5 py-3.5">
                  <p className="noema-label">Recent knowledge</p>
                  <a
                    href="#/app/knowledge"
                    className="noema-link inline-flex items-center gap-1 text-xs font-medium text-brand-text"
                  >
                    View all
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
                {data.recentKnowledge.length === 0 ? (
                  <p className="px-5 py-6 text-sm text-muted-foreground">No knowledge items yet.</p>
                ) : (
                  <div>
                    {data.recentKnowledge.slice(0, 6).map((k) => (
                      <a
                        key={k.id}
                        href={`#/app/knowledge/${k.id}`}
                        className="flex items-start gap-3 border-b border-border/70 px-5 py-3 transition-colors last:border-0 hover:bg-accent/40"
                      >
                        <span
                          className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent"
                          aria-hidden="true"
                        >
                          <ContentTypeIcon type={k.contentType} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{k.title}</span>
                          {k.summary && (
                            <span className="mt-0.5 block truncate text-xs text-muted-foreground">{k.summary}</span>
                          )}
                          <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                            <StatusBadge status={k.status} />
                            <span>{TYPE_LABELS[k.contentType] ?? k.contentType}</span>
                            {k.project && (
                              <span className="inline-flex items-center gap-1">
                                <span
                                  className="h-1.5 w-1.5 rounded-full"
                                  style={{ backgroundColor: k.project.color }}
                                  aria-hidden="true"
                                />
                                {k.project.name}
                              </span>
                            )}
                            <span>{timeAgo(k.createdAt)}</span>
                          </span>
                        </span>
                      </a>
                    ))}
                  </div>
                )}
              </div>
              </Reveal>

              {/* Active agent tasks */}
              <Reveal>
              <div className="noema-panel overflow-hidden">
                <div className="flex items-center justify-between border-b border-border/70 px-5 py-3.5">
                  <p className="noema-label">Active agent tasks</p>
                  <a
                    href="#/app/agents"
                    className="noema-link inline-flex items-center gap-1 text-xs font-medium text-brand-text"
                  >
                    All agents
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
                {data.activeTasks.length === 0 ? (
                  <p className="px-5 py-6 text-sm text-muted-foreground">
                    No running tasks — delegate something from the{' '}
                    <a href="#/app/agents" className="noema-link text-brand-text">
                      Agents
                    </a>{' '}
                    page.
                  </p>
                ) : (
                  <div>
                    {data.activeTasks.map((t) => (
                      <a
                        key={t.id}
                        href={`#/app/agents/${t.id}`}
                        className="flex items-center gap-3 border-b border-border/70 px-5 py-3 transition-colors last:border-0 hover:bg-accent/40"
                      >
                        <span
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent"
                          aria-hidden="true"
                        >
                          <Bot className="h-4 w-4 text-foreground" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{t.title}</span>
                          <span className="mt-0.5 block text-xs text-muted-foreground">
                            {WORKFLOW_LABELS[t.workflow] ?? t.workflow} · {timeAgo(t.createdAt)}
                          </span>
                        </span>
                        <StatusBadge status={t.status} />
                      </a>
                    ))}
                  </div>
                )}
              </div>
              </Reveal>

              {/* Processing queue */}
              {data.processing.length > 0 && (
                <Reveal>
                <div className="noema-panel overflow-hidden">
                  <div className="border-b border-border/70 px-5 py-3.5">
                    <p className="noema-label">Processing queue</p>
                  </div>
                  <div>
                    {data.processing.map((p) => (
                      <a
                        key={p.id}
                        href={`#/app/knowledge/${p.id}`}
                        className="flex flex-col gap-2 border-b border-border/70 px-5 py-3 transition-colors last:border-0 hover:bg-accent/40 sm:flex-row sm:items-center"
                      >
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{p.title}</span>
                          <div
                            className="noema-progress mt-2"
                            role="progressbar"
                            aria-valuenow={p.progress}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-label={`Progress ${p.progress}%`}
                          >
                            <div className="noema-progress-bar" style={{ width: `${p.progress}%` }} />
                          </div>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          <span className="text-xs tabular-nums text-muted-foreground">{p.progress}%</span>
                          <StatusBadge status={p.status} />
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
                </Reveal>
              )}
            </>
          )}
        </div>

        {/* Right column */}
        <div className="min-w-0 space-y-5 sm:space-y-6">
          {isLoading || !data ? (
            <LoadingRows rows={3} />
          ) : (
            <>
              {/* Recent projects */}
              <Reveal>
              <div className="noema-panel overflow-hidden">
                <div className="flex items-center justify-between border-b border-border/70 px-5 py-3.5">
                  <p className="noema-label">Recent projects</p>
                  <a
                    href="#/app/projects"
                    className="noema-link inline-flex items-center gap-1 text-xs font-medium text-brand-text"
                  >
                    View all
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
                {data.recentProjects.length === 0 ? (
                  <p className="px-5 py-6 text-sm text-muted-foreground">
                    No projects yet —{' '}
                    <a href="#/app/projects" className="noema-link text-brand-text">
                      create one
                    </a>
                    .
                  </p>
                ) : (
                  <div>
                    {data.recentProjects.map((p) => (
                      <a
                        key={p.id}
                        href={`#/app/projects/${p.id}`}
                        className="flex items-center gap-3 border-b border-border/70 px-5 py-3 transition-colors last:border-0 hover:bg-accent/40"
                      >
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: p.color }}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">{p.name}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {p.knowledgeCount} {p.knowledgeCount === 1 ? 'item' : 'items'}
                        </span>
                      </a>
                    ))}
                  </div>
                )}
              </div>
              </Reveal>

              {/* Recent activity */}
              <Reveal>
              <div className="noema-panel overflow-hidden">
                <div className="flex items-center justify-between border-b border-border/70 px-5 py-3.5">
                  <p className="noema-label">Recent activity</p>
                  <a
                    href="#/app/activity"
                    className="noema-link inline-flex items-center gap-1 text-xs font-medium text-brand-text"
                  >
                    View all
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </a>
                </div>
                {data.activity.length === 0 ? (
                  <p className="px-5 py-6 text-sm text-muted-foreground">
                    No activity yet — it appears as you work.
                  </p>
                ) : (
                  <div>
                    {data.activity.slice(0, 8).map((ev) => {
                      const Icon = activityIcon(ev.type)
                      return (
                        <div
                          key={ev.id}
                          className="flex items-start gap-3 border-b border-border/70 px-5 py-3 last:border-0"
                        >
                          <span
                            className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent"
                            aria-hidden="true"
                          >
                            <Icon className="h-4 w-4 text-foreground" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="line-clamp-2 text-sm leading-snug">{ev.summary}</p>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              {ev.actor} · {timeAgo(ev.createdAt)}
                            </p>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
              </Reveal>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
