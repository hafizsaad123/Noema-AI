// Activity feed — captures, processing, agents, documents, team and decisions.
// Rendered as a timeline: day groups, gold dots on a hairline rail.
'use client'

import { useState } from 'react'
import { useSessionStore } from '@/app/session-store'
import { api } from '@/lib/noema/client'
import { useQuery } from '@tanstack/react-query'
import { Stagger, StaggerItem } from '@/components/noema/shared/motion'
import { PageHeader } from '@/components/noema/shared/page'
import { EmptyState, ErrorNote, LoadingRows } from '@/components/noema/shared/states'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { formatDistanceToNow } from 'date-fns'
import type { LucideIcon } from 'lucide-react'
import { Activity, Bot, FileText, Loader2, Pencil, Plus, Scale, Search, Trash2, Users } from 'lucide-react'

type ActivityFilter = 'all' | 'captures' | 'processing' | 'agents' | 'documents' | 'team' | 'decisions'

const FILTERS: { value: ActivityFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'captures', label: 'Captures' },
  { value: 'processing', label: 'Processing' },
  { value: 'agents', label: 'Agents' },
  { value: 'documents', label: 'Documents' },
  { value: 'team', label: 'Team' },
  { value: 'decisions', label: 'Decisions' },
]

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
  return ACTIVITY_ICONS[type] ?? Activity
}

interface ActivityEvent {
  id: string
  type: string
  summary: string
  actor: string
  actorColor: string
  entityType: string
  entityId: string
  createdAt: string
}

interface ActivityResponse {
  events: ActivityEvent[]
}

/** Calendar-day bucket for a timestamp — Today, Yesterday, or a long date. */
function dayLabel(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return 'Earlier'
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const diffDays = Math.round((startOfDay(new Date()) - startOfDay(d)) / 86_400_000)
  if (diffDays <= 0) return 'Today'
  if (diffDays === 1) return 'Yesterday'
  return d.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })
}

export function ActivityView() {
  const session = useSessionStore((s) => s.session)
  const workspaceId = session?.activeWorkspaceId ?? ''
  const [filter, setFilter] = useState<ActivityFilter>('all')

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['activity', filter, workspaceId],
    queryFn: () => {
      const params = new URLSearchParams()
      params.set('filter', filter)
      if (workspaceId) params.set('workspaceId', workspaceId)
      return api<ActivityResponse>(`/api/activity?${params.toString()}`)
    },
  })

  // Group events by day (insertion order preserved) — purely presentational.
  const groups: { label: string; events: ActivityEvent[] }[] = []
  if (data) {
    for (const ev of data.events) {
      const label = dayLabel(ev.createdAt)
      const last = groups[groups.length - 1]
      if (last && last.label === label) last.events.push(ev)
      else groups.push({ label, events: [ev] })
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        className="mb-0"
        eyebrow="Workspace"
        title="Activity"
        description="What you and your team have been doing in this workspace."
      />

      <Tabs value={filter} onValueChange={(v) => setFilter(v as ActivityFilter)}>
        <TabsList className="noema-seg h-auto w-full flex-wrap justify-start sm:w-auto">
          {FILTERS.map((f) => (
            <TabsTrigger
              key={f.value}
              value={f.value}
              className="h-auto gap-1.5 rounded-full px-3.5 py-1.5 text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[0_1px_2px_rgba(22,22,29,0.1),0_2px_6px_-2px_rgba(22,22,29,0.08)]"
            >
              {f.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {isError ? (
        <ErrorNote
          message={error instanceof Error ? error.message : 'Could not load activity'}
          onRetry={() => void refetch()}
        />
      ) : isLoading ? (
        <LoadingRows rows={5} />
      ) : !data || data.events.length === 0 ? (
        <EmptyState
          icon={Activity}
          title="No activity yet"
          description="It appears as you and your team work — captures, processing, agents and more."
        />
      ) : (
        <Stagger className="space-y-8" gap={0.09}>
          {groups.map((g) => (
            <StaggerItem key={g.label}>
              <section aria-label={`${g.label}'s activity`}>
                <div className="mb-3 flex items-center gap-3">
                  <p className="noema-label">{g.label}</p>
                  <span className="noema-hr min-w-8 flex-1" aria-hidden="true" />
                  <span className="noema-count text-[11px] text-muted-foreground">{g.events.length}</span>
                </div>
                <Stagger as="ul" className="relative ml-1 space-y-1 border-l border-border/80" gap={0.05} y={10}>
                  {g.events.map((ev) => {
                    const Icon = activityIcon(ev.type)
                    const d = new Date(ev.createdAt)
                    const when = Number.isNaN(d.getTime()) ? '' : formatDistanceToNow(d, { addSuffix: true })
                    return (
                      <StaggerItem
                        key={ev.id}
                        as="li"
                        className="group relative rounded-xl py-2.5 pl-7 pr-3 transition-colors duration-150 hover:bg-accent/40"
                      >
                        <span
                          className="absolute -left-[5px] top-[26px] h-2 w-2 rounded-full bg-brand ring-4 ring-background transition-transform duration-200 group-hover:scale-125"
                          aria-hidden="true"
                        />
                        <div className="flex items-start gap-3.5">
                          <span className="noema-shadow-soft flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-card text-muted-foreground transition-colors duration-200 group-hover:border-brand-deep/25 group-hover:bg-brand-soft/50">
                            <Icon
                              className={
                                ev.type === 'processing'
                                  ? 'h-4 w-4 animate-spin text-brand-text'
                                  : 'h-4 w-4 text-muted-foreground'
                              }
                              aria-hidden="true"
                            />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm leading-relaxed text-foreground">{ev.summary}</p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                              <span
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: ev.actorColor || 'var(--muted-foreground)' }}
                                aria-hidden="true"
                              />
                              <span className="truncate">{ev.actor}</span>
                              <span aria-hidden="true">·</span>
                              <time dateTime={ev.createdAt} className="noema-count">
                                {when}
                              </time>
                            </div>
                          </div>
                        </div>
                      </StaggerItem>
                    )
                  })}
                </Stagger>
              </section>
            </StaggerItem>
          ))}
        </Stagger>
      )}
    </div>
  )
}
