// Inbox — ClickUp-style unified inbox (v7). Four underline tabs triage the
// notification stream client-side (Primary: unread agent/processing — the
// work that matters · Other: team & system · Later: read work kept for
// context · Cleared: read team/system), with a type filter row and a
// "Clear all" sweep. The v6 processing pipeline (in-flight jobs, failed
// retries, review queue, new captures) lives on Primary — preserved with
// every original action. The star: the "Inbox Zero" motivational empty
// state with a rotating quote.
'use client'

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useSessionStore } from '@/app/session-store'
import { useRouter } from '@/app/router'
import { api, ApiError, jsonBody } from '@/lib/noema/client'
import { useAiSidebar } from '@/components/noema/app/ai-sidebar-store'
import { EASE, Stagger, StaggerItem } from '@/components/noema/shared/motion'
import { NoemaMascot } from '@/components/noema/shared/logo'
import { PageHeader } from '@/components/noema/shared/page'
import { ContentTypeIcon, TYPE_LABELS } from '@/components/noema/shared/status'
import { EmptyState, ErrorNote, LoadingRows } from '@/components/noema/shared/states'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { NotificationData } from '@/components/noema/shared/types'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { formatDistanceToNow } from 'date-fns'
import type { LucideIcon } from 'lucide-react'
import {
  Activity,
  AlertTriangle,
  Bell,
  Bot,
  CheckCheck,
  Clock,
  Copy,
  FileQuestion,
  Funnel,
  Inbox as InboxIcon,
  Info,
  Loader2,
  MessageSquareText,
  PartyPopper,
  Plus,
  RotateCcw,
  Sparkles,
  Users,
} from 'lucide-react'

interface InboxItemBase {
  id: string
  title: string
  contentType: string
}
interface ProcessingItem extends InboxItemBase {
  status: string
  progress: number
  createdAt: string
}
interface FailedItem extends InboxItemBase {
  processingError: string | null
  updatedAt: string
}
interface ReadyItem extends InboxItemBase {
  sourceType?: string
  summary: string | null
  createdAt: string
  project: { id: string; name: string; color: string } | null
}
interface DuplicateItem extends InboxItemBase {
  updatedAt: string
  original: { id: string; title: string }
}

interface InboxData {
  processing: ProcessingItem[]
  failed: FailedItem[]
  recent: ReadyItem[]
  unclassified: ReadyItem[]
  duplicates: DuplicateItem[]
  counts: { processing: number; failed: number; review: number }
}

/* ------------------------------------------------------------------ */
/* ClickUp tab model — client-side bucketing over the notification list */
/* ------------------------------------------------------------------ */

type InboxTab = 'primary' | 'other' | 'later' | 'cleared'
type TypeFilter = 'all' | 'agent' | 'processing' | 'team' | 'system'

const TABS: { key: InboxTab; label: string; icon: LucideIcon }[] = [
  { key: 'primary', label: 'Primary', icon: InboxIcon },
  { key: 'other', label: 'Other', icon: Activity },
  { key: 'later', label: 'Later', icon: Clock },
  { key: 'cleared', label: 'Cleared', icon: CheckCheck },
]

const TYPE_FILTERS: { value: TypeFilter; label: string; icon: LucideIcon }[] = [
  { value: 'all', label: 'All', icon: Funnel },
  { value: 'agent', label: 'Agents', icon: Bot },
  { value: 'processing', label: 'Processing', icon: Loader2 },
  { value: 'team', label: 'Team', icon: Users },
  { value: 'system', label: 'System', icon: Info },
]

/** Row-section header per tab — keeps the v6 section rhythm with live counts. */
const TAB_SECTIONS: Record<InboxTab, { id: string; label: string; icon: LucideIcon; iconClass?: string }> = {
  primary: { id: 'inbox-notifications', label: 'New for you', icon: Bell, iconClass: 'text-brand-text' },
  other: { id: 'inbox-other', label: 'Team & system', icon: Activity },
  later: { id: 'inbox-later', label: 'Kept for context', icon: Clock },
  cleared: { id: 'inbox-cleared', label: 'Cleared activity', icon: CheckCheck },
}

/** Icon + tone for a notification row tile, keyed by notification type. */
const NOTIF_META: Record<string, { icon: LucideIcon; tone: 'gold' | 'muted' }> = {
  agent: { icon: Bot, tone: 'gold' },
  processing: { icon: Loader2, tone: 'gold' },
  team: { icon: Users, tone: 'muted' },
  system: { icon: Info, tone: 'muted' },
}

/* ------------------------------------------------------------------ */
/* Motivational quotes — one per day, one key word carries the gold mark */
/* ------------------------------------------------------------------ */

interface Quote {
  text: string
  /** Substring within `text` to paint with the gold marker highlight. */
  mark: string
  author: string
}

const QUOTES: Quote[] = [
  { text: 'If you think you can, you can. And if you think you can’t, you’re right.', mark: 'you can', author: 'Mary Kay Ash' },
  { text: 'Well begun is half done.', mark: 'half done', author: 'Aristotle' },
  { text: 'Perfection is achieved, not when there is nothing more to add, but when there is nothing left to take away.', mark: 'achieved', author: 'Antoine de Saint-Exupéry' },
  { text: 'Long-term consistency trumps short-term intensity.', mark: 'consistency', author: 'Bruce Lee' },
  { text: 'You may not control all the events that happen to you, but you can decide not to be reduced by them.', mark: 'decide', author: 'Maya Angelou' },
  { text: 'Luck is what happens when preparation meets opportunity.', mark: 'preparation', author: 'Seneca' },
  { text: 'The journey of a thousand miles begins with a single step.', mark: 'single step', author: 'Lao Tzu' },
  { text: 'The secret of getting ahead is getting started.', mark: 'started', author: 'Mark Twain' },
  { text: 'It does not matter how slowly you go as long as you do not stop.', mark: 'not stop', author: 'Confucius' },
  { text: 'It always seems impossible until it is done.', mark: 'done', author: 'Nelson Mandela' },
]

/** v6 — rows use the shared `.noema-row` dense treatment: quiet at rest,
 *  alive on hover (tinted surface, hairline border, soft shadow). */
function timeAgo(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return formatDistanceToNow(d, { addSuffix: true })
}

/** Icon tile for an inbox row — quiet porcelain chip, tinted by attention level.
 *  `live` traces a slow gold orbit around the tile (processing surfaces).
 *  `icon` overrides the content-type glyph (used for notification types). */
function TypeTile({
  type,
  tone = 'muted',
  live = false,
  icon: Icon,
}: {
  type: string
  tone?: 'muted' | 'gold' | 'danger' | 'warning'
  live?: boolean
  icon?: LucideIcon
}) {
  return (
    <span
      className={cn(
        'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border',
        live && 'noema-ring-live',
        tone === 'gold' && 'border-brand-deep/25 bg-brand-soft/70 text-brand-text',
        tone === 'danger' && 'border-destructive/25 bg-destructive/5',
        tone === 'warning' && 'border-warning/25 bg-warning/5',
        tone === 'muted' && 'border-border/70 bg-accent'
      )}
    >
      {Icon ? (
        <Icon
          className={cn(
            'h-4 w-4',
            tone === 'danger' && 'text-destructive',
            tone === 'warning' && 'text-warning',
            tone === 'gold' && 'text-brand-text'
          )}
          aria-hidden="true"
        />
      ) : (
        <ContentTypeIcon
          type={type}
          className={cn(
            'h-4 w-4',
            tone === 'danger' && 'text-destructive',
            tone === 'warning' && 'text-warning',
            tone === 'gold' && 'text-brand-text'
          )}
        />
      )}
    </span>
  )
}

/** Section heading — tracked-out label, leading glyph and a quiet count. */
function SectionLabel({
  id,
  icon: Icon,
  iconClass,
  count,
  children,
}: {
  id: string
  icon: LucideIcon
  iconClass?: string
  count?: number
  children: ReactNode
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h2 id={id} className="noema-label flex items-center gap-1.5">
        <Icon className={cn('h-3.5 w-3.5', iconClass)} aria-hidden="true" />
        {children}
      </h2>
      {count !== undefined && <span className="noema-count text-[11px] text-muted-foreground">{count}</span>}
    </div>
  )
}

/** Renders a quote with its key word carrying the gold marker highlight. */
function QuoteText({ quote }: { quote: Quote }) {
  const at = quote.text.indexOf(quote.mark)
  if (at < 0) return <>{quote.text}</>
  return (
    <>
      {quote.text.slice(0, at)}
      <span className="noema-motivate-mark">{quote.mark}</span>
      {quote.text.slice(at + quote.mark.length)}
    </>
  )
}

/** The star — the ClickUp "Inbox Zero" celebration: mascot in a soft gold
 *  glow, a tracked label, and the quote of the day with one marked word. */
function InboxZero() {
  const router = useRouter()
  const quote = useMemo(() => {
    // Quote of the day — deterministic, so the pick is stable per mount.
    const now = new Date()
    const start = new Date(now.getFullYear(), 0, 0)
    const day = Math.floor((now.getTime() - start.getTime()) / 86_400_000)
    return QUOTES[day % QUOTES.length]
  }, [])

  return (
    <div className="noema-motivate">
      <span className="noema-glow noema-float isolate inline-flex" aria-hidden="true">
        <NoemaMascot size={72} />
      </span>
      <h2 className="noema-display-sm mt-3 text-[1.55rem] text-foreground">Inbox Zero</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        You cleared everything that needed you. Beautifully done.
      </p>
      <hr className="noema-hr my-6" aria-hidden="true" />
      <p className="noema-label flex items-center justify-center gap-1.5">
        <PartyPopper className="h-3.5 w-3.5 text-brand-text" aria-hidden="true" />
        Motivation
      </p>
      <blockquote className="mt-3">
        <p className="text-base font-medium leading-relaxed text-foreground">
          <QuoteText quote={quote} />
        </p>
        <footer className="mt-1.5 text-xs italic text-muted-foreground">— {quote.author}</footer>
      </blockquote>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
        <Button size="sm" className="btn-3d noema-press" onClick={() => router.go('/app/ask')}>
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Ask Noema AI
        </Button>
        <Button variant="outline" size="sm" className="noema-press" onClick={() => router.go('/app/knowledge/new')}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Add knowledge
        </Button>
      </div>
    </div>
  )
}

/** Notification list row — unread work wears a soft gold tint, a gold pulse
 *  dot, and a semibold title; clicking marks read and follows the link. */
function NotificationRow({ n, onOpen }: { n: NotificationData; onOpen: (n: NotificationData) => void }) {
  const meta = NOTIF_META[n.type] ?? { icon: Activity, tone: 'muted' as const }
  return (
    <button
      type="button"
      className="noema-row group w-full flex-wrap text-left"
      style={n.read ? undefined : { backgroundColor: 'color-mix(in srgb, var(--brand) 5%, transparent)' }}
      onClick={() => onOpen(n)}
    >
      <span className="relative shrink-0">
        <TypeTile type={n.type} icon={meta.icon} tone={meta.tone} live={n.type === 'processing' && !n.read} />
        {!n.read && (
          <span
            className="noema-pulse absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-card bg-brand"
            aria-hidden="true"
          />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn('truncate text-sm text-foreground', n.read ? 'font-normal' : 'font-semibold')}>{n.title}</p>
        {n.body && <p className="mt-0.5 truncate text-xs text-muted-foreground">{n.body}</p>}
      </div>
      <span className="noema-count shrink-0 text-[11px] text-muted-foreground">{timeAgo(n.createdAt)}</span>
    </button>
  )
}

export function InboxView() {
  const session = useSessionStore((s) => s.session)
  const workspaceId = session?.activeWorkspaceId ?? ''
  const queryClient = useQueryClient()
  const openAiSidebar = useAiSidebar((s) => s.openSidebar)
  const notifications = useSessionStore((s) => s.notifications)
  const refreshNotifications = useSessionStore((s) => s.refreshNotifications)
  const markNotificationsRead = useSessionStore((s) => s.markNotificationsRead)
  const router = useRouter()
  const reduced = useReducedMotion()
  const [retryingId, setRetryingId] = useState<string | null>(null)
  const [tab, setTab] = useState<InboxTab>('primary')
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all')
  const [clearing, setClearing] = useState(false)
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])

  // Keep the notification stream fresh when landing here directly — the
  // topbar bell shares this store, so badges stay in sync with this view.
  useEffect(() => {
    void refreshNotifications()
  }, [refreshNotifications])

  const inboxQuery = useQuery({
    queryKey: ['inbox', workspaceId],
    queryFn: () =>
      api<InboxData>(`/api/inbox${workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : ''}`),
    refetchInterval: (query) => {
      const data = query.state.data as InboxData | undefined
      // Poll while anything is in flight; calm otherwise.
      return data && data.processing.length > 0 ? 3000 : false
    },
  })

  const retry = async (item: FailedItem) => {
    if (retryingId) return
    setRetryingId(item.id)
    try {
      await api(`/api/knowledge/${item.id}/retry`, { method: 'POST' })
      toast.success(`Reprocessing “${item.title}”`)
      await queryClient.invalidateQueries({ queryKey: ['inbox'] })
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not retry this item.')
    } finally {
      setRetryingId(null)
    }
  }

  /* ---- ClickUp bucketing: Primary/Other/Later/Cleared over the stream ---- */
  const buckets = useMemo(() => {
    const work = notifications.filter((n) => n.type === 'agent' || n.type === 'processing')
    const social = notifications.filter((n) => n.type !== 'agent' && n.type !== 'processing')
    return {
      primary: work.filter((n) => !n.read),
      other: social,
      later: work.filter((n) => n.read),
      cleared: social.filter((n) => n.read),
    }
  }, [notifications])

  /** Unread counts on Primary/Other; totals on the read-only buckets. */
  const tabCounts: Record<InboxTab, number> = {
    primary: buckets.primary.length,
    other: buckets.other.filter((n) => !n.read).length,
    later: buckets.later.length,
    cleared: buckets.cleared.length,
  }

  /** The current tab's rows, narrowed by the active type filter. */
  const rows = useMemo(() => {
    const bucket = buckets[tab]
    return typeFilter === 'all' ? bucket : bucket.filter((n) => n.type === typeFilter)
  }, [buckets, tab, typeFilter])

  const visibleUnread = rows.filter((n) => !n.read).length
  const activeFilterLabel = TYPE_FILTERS.find((f) => f.value === typeFilter)?.label

  const data = inboxQuery.data
  const busy = (data?.processing.length ?? 0) > 0
  const showFailed = !!data && data.failed.length > 0
  const showProcessing = !!data && data.processing.length > 0
  const showReview = !!data && (data.unclassified.length > 0 || data.duplicates.length > 0)
  const showRecent = !!data && data.recent.length > 0
  const pipelineLive = showFailed || showProcessing || showReview || showRecent

  /** Primary is only "zero" when the pipeline is calm AND no unread work. */
  const tabEmpty = tab === 'primary' ? !pipelineLive && buckets.primary.length === 0 : buckets[tab].length === 0
  const filteredEmpty = !tabEmpty && rows.length === 0

  const askAbout = (title: string) =>
    openAiSidebar({ question: `Tell me about “${title}” — what is it, and what does it contain?` })

  /** Clicking a notification follows the existing bell behavior: mark read,
   *  then navigate. Links are stored with a leading hash — normalize it. */
  const openNotification = (n: NotificationData) => {
    void markNotificationsRead(n.id)
    if (n.link) router.go(n.link.replace(/^#/, ''))
  }

  /** "Clear all" — mark every currently-visible unread row read (per id via
   *  the existing read API), refresh the shared store, celebrate. */
  const clearAll = async () => {
    if (clearing) return
    const targets = rows.filter((n) => !n.read)
    if (targets.length === 0) return
    setClearing(true)
    try {
      await Promise.all(targets.map((n) => api('/api/notifications/read', jsonBody({ id: n.id }))))
      await refreshNotifications()
      toast.success('Inbox cleared')
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not clear the inbox.')
    } finally {
      setClearing(false)
    }
  }

  /** Roving-tabindex keyboard support for the tab bar. */
  const onTabbarKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Home' && e.key !== 'End') return
    e.preventDefault()
    const current = TABS.findIndex((t) => t.key === tab)
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? TABS.length - 1
          : (current + (e.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length
    const nextTab = TABS[next]
    if (!nextTab) return
    tabRefs.current[next]?.focus()
    setTab(nextTab.key)
  }

  const section = TAB_SECTIONS[tab]

  return (
    <div className="space-y-6">
      <PageHeader
        className="mb-0"
        eyebrow="Workspace"
        title="Inbox"
        description="Everything entering your workspace — processed, flagged and ready for review."
        actions={
          data && (
            <div className="flex flex-wrap items-center gap-1.5">
              {busy && (
                <span className="noema-chip" data-tone="brand">
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  <span className="noema-count">{data.counts.processing}</span> processing
                </span>
              )}
              {data.counts.failed > 0 && (
                <span className="noema-chip" data-tone="danger">
                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  <span className="noema-count">{data.counts.failed}</span> failed
                </span>
              )}
              {data.counts.review > 0 && (
                <span className="noema-chip" data-tone="warning">
                  <FileQuestion className="h-3 w-3" aria-hidden="true" />
                  <span className="noema-count">{data.counts.review}</span> to review
                </span>
              )}
              {!busy && data.counts.failed === 0 && data.counts.review === 0 && (
                <span className="noema-chip" data-tone="success">
                  <CheckCheck className="h-3 w-3" aria-hidden="true" />
                  All clear
                </span>
              )}
            </div>
          )
        }
      />

      {/* ClickUp underline tabs — the gold mark slides under the active tab */}
      <div className="noema-tabbar" role="tablist" aria-label="Inbox sections" onKeyDown={onTabbarKeyDown}>
        {TABS.map((t, i) => {
          const TabIcon = t.icon
          return (
            <button
              key={t.key}
              ref={(el) => {
                tabRefs.current[i] = el
              }}
              type="button"
              role="tab"
              id={`inbox-tab-${t.key}`}
              aria-selected={tab === t.key}
              aria-controls="inbox-panel"
              tabIndex={tab === t.key ? 0 : -1}
              data-active={tab === t.key}
              className="noema-tab"
              onClick={() => setTab(t.key)}
            >
              <TabIcon className="h-4 w-4" aria-hidden="true" />
              {t.label}
              {tabCounts[t.key] > 0 && <span className="noema-tab-count">{tabCounts[t.key]}</span>}
            </button>
          )
        })}
      </div>

      {/* Toolbar — type filter on the left, the "Clear all" sweep on the right */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="noema-press h-8 rounded-full">
                <Funnel className="h-3.5 w-3.5" aria-hidden="true" />
                Filter
                {typeFilter !== 'all' && <span className="text-brand-text">· {activeFilterLabel}</span>}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-44">
              <DropdownMenuRadioGroup value={typeFilter} onValueChange={(v) => setTypeFilter(v as TypeFilter)}>
                {TYPE_FILTERS.map((f) => {
                  const FilterIcon = f.icon
                  return (
                    <DropdownMenuRadioItem key={f.value} value={f.value}>
                      <FilterIcon className="h-4 w-4" aria-hidden="true" />
                      {f.label}
                    </DropdownMenuRadioItem>
                  )
                })}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          {typeFilter !== 'all' && (
            <span className="noema-count text-[11px] text-muted-foreground" aria-live="polite">
              {rows.length} of {buckets[tab].length}
            </span>
          )}
        </div>
        <Button
          variant="outline"
          size="sm"
          className="noema-press h-8 shrink-0"
          onClick={() => void clearAll()}
          disabled={clearing || visibleUnread === 0}
        >
          {clearing ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          Clear all
        </Button>
      </div>

      {inboxQuery.isLoading ? (
        <LoadingRows rows={4} />
      ) : inboxQuery.isError ? (
        <ErrorNote message="Could not load your inbox." onRetry={() => void inboxQuery.refetch()} />
      ) : (
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={tab}
            role="tabpanel"
            id="inbox-panel"
            aria-labelledby={`inbox-tab-${tab}`}
            className="space-y-5"
            initial={reduced ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
            transition={{ duration: reduced ? 0 : 0.22, ease: EASE }}
          >
            {tabEmpty ? (
              <InboxZero />
            ) : filteredEmpty ? (
              <EmptyState
                icon={Funnel}
                title="No matches here"
                description={`Nothing in this tab matches the “${activeFilterLabel ?? 'type'}” filter.`}
                action={{ label: 'Show all', onClick: () => setTypeFilter('all') }}
              />
            ) : (
              <>
                {/* v6 pipeline — the work that matters, on Primary only and
                    only while the stream is unfiltered */}
                {tab === 'primary' && typeFilter === 'all' && (
                  <>
                    {/* Failed — needs attention first */}
                    {showFailed && (
                      <section aria-labelledby="inbox-failed" className="space-y-3">
                        <SectionLabel id="inbox-failed" icon={AlertTriangle} iconClass="text-destructive" count={data!.failed.length}>
                          Failed — needs attention
                        </SectionLabel>
                        <Stagger className="noema-panel flex flex-col gap-1 p-2" gap={0.05}>
                          {data!.failed.map((item) => (
                            <StaggerItem
                              key={item.id}
                              className={cn('noema-row group flex-wrap')}
                            >
                              <TypeTile type={item.contentType} tone="danger" />
                              <div className="min-w-0 flex-1">
                                <a
                                  href={`#/app/knowledge/${item.id}`}
                                  className="block truncate text-sm font-medium text-foreground underline-offset-2 transition-colors duration-150 group-hover:text-brand-text hover:underline"
                                >
                                  {item.title}
                                </a>
                                <p className="mt-0.5 truncate text-xs text-destructive">
                                  {item.processingError ?? 'Processing failed.'}
                                </p>
                                <p className="noema-count mt-0.5 text-[11px] text-muted-foreground">Failed {timeAgo(item.updatedAt)}</p>
                              </div>
                              <Button
                                variant="outline"
                                size="sm"
                                className="noema-press h-8 shrink-0 rounded-lg"
                                onClick={() => void retry(item)}
                                disabled={retryingId !== null}
                              >
                                {retryingId === item.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                ) : (
                                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                                Retry
                              </Button>
                            </StaggerItem>
                          ))}
                        </Stagger>
                      </section>
                    )}

                    {(showProcessing || showReview || showRecent) && showFailed && (
                      <hr className="noema-hr" aria-hidden="true" />
                    )}

                    {/* Processing — live progress */}
                    {showProcessing && (
                      <section aria-labelledby="inbox-processing" className="space-y-3">
                        <SectionLabel id="inbox-processing" icon={Loader2} iconClass="text-brand-text" count={data!.processing.length}>
                          Processing now
                        </SectionLabel>
                        <Stagger className="noema-panel flex flex-col gap-1 p-2" gap={0.05}>
                          {data!.processing.map((item) => (
                            <StaggerItem
                              key={item.id}
                              className={cn('noema-row group flex-wrap')}
                            >
                              <TypeTile type={item.contentType} tone="gold" live />
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium text-foreground">{item.title}</p>
                                <div className="mt-1.5 flex items-center gap-2.5">
                                  <div
                                    className="noema-progress max-w-56"
                                    role="progressbar"
                                    aria-valuenow={item.progress}
                                    aria-valuemin={0}
                                    aria-valuemax={100}
                                    aria-label={`Processing ${item.title}`}
                                  >
                                    <div className="noema-progress-bar" style={{ width: `${item.progress}%` }} />
                                  </div>
                                  <span className="noema-count text-[11px] text-muted-foreground">{item.progress}%</span>
                                </div>
                              </div>
                              <span className="noema-count shrink-0 text-[11px] text-muted-foreground">{timeAgo(item.createdAt)}</span>
                            </StaggerItem>
                          ))}
                        </Stagger>
                      </section>
                    )}

                    {(showFailed || showProcessing) && (showReview || showRecent) && (
                      <hr className="noema-hr" aria-hidden="true" />
                    )}

                    {/* Review queue — unclassified + duplicates */}
                    {showReview && (
                      <section aria-labelledby="inbox-review" className="space-y-3">
                        <SectionLabel
                          id="inbox-review"
                          icon={FileQuestion}
                          iconClass="text-warning"
                          count={data!.unclassified.length + data!.duplicates.length}
                        >
                          Ready to review
                        </SectionLabel>
                        <Stagger className="noema-panel flex flex-col gap-1 p-2" gap={0.05}>
                          {data!.unclassified.map((item) => (
                            <StaggerItem
                              key={`un-${item.id}`}
                              className={cn('noema-row group flex-wrap')}
                            >
                              <TypeTile type={item.contentType} tone="warning" />
                              <div className="min-w-0 flex-1">
                                <a
                                  href={`#/app/knowledge/${item.id}`}
                                  className="block truncate text-sm font-medium text-foreground underline-offset-2 transition-colors duration-150 group-hover:text-brand-text hover:underline"
                                >
                                  {item.title}
                                </a>
                                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                                  {item.summary ?? 'No summary yet'} · no project, no tags
                                </p>
                              </div>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="noema-press h-8 shrink-0 rounded-lg text-muted-foreground"
                                onClick={() => askAbout(item.title)}
                              >
                                <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
                                Ask AI
                              </Button>
                              <Button variant="outline" size="sm" className="noema-press h-8 shrink-0 rounded-lg" asChild>
                                <a href={`#/app/knowledge/${item.id}`}>Classify</a>
                              </Button>
                            </StaggerItem>
                          ))}
                          {data!.duplicates.map((item) => (
                            <StaggerItem
                              key={`dup-${item.id}`}
                              className={cn('noema-row group flex-wrap')}
                            >
                              <span
                                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-warning/25 bg-warning/5 text-warning"
                                aria-hidden="true"
                              >
                                <Copy className="h-4 w-4" />
                              </span>
                              <div className="min-w-0 flex-1">
                                <a
                                  href={`#/app/knowledge/${item.id}`}
                                  className="block truncate text-sm font-medium text-foreground underline-offset-2 transition-colors duration-150 group-hover:text-brand-text hover:underline"
                                >
                                  {item.title}
                                </a>
                                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                                  Looks like a duplicate of{' '}
                                  <a
                                    href={`#/app/knowledge/${item.original.id}`}
                                    className="font-medium text-foreground underline-offset-2 hover:underline"
                                  >
                                    {item.original.title}
                                  </a>
                                </p>
                              </div>
                              <span className="noema-count shrink-0 text-[11px] text-muted-foreground">{timeAgo(item.updatedAt)}</span>
                            </StaggerItem>
                          ))}
                        </Stagger>
                      </section>
                    )}

                    {(showFailed || showProcessing || showReview) && showRecent && (
                      <hr className="noema-hr" aria-hidden="true" />
                    )}

                    {/* New — last 24h */}
                    {showRecent && (
                      <section aria-labelledby="inbox-new" className="space-y-3">
                        <SectionLabel id="inbox-new" icon={Sparkles} iconClass="text-brand-text" count={data!.recent.length}>
                          New — last 24 hours
                        </SectionLabel>
                        <Stagger className="noema-panel flex flex-col gap-1 p-2" gap={0.05}>
                          {data!.recent.map((item, i) => (
                            <StaggerItem
                              key={item.id}
                              className={cn('noema-row group flex-wrap')}
                            >
                              <span className="relative shrink-0">
                                <TypeTile type={item.contentType} />
                                <span
                                  className={cn(
                                    'absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-card bg-brand',
                                    i === 0 && 'noema-pulse'
                                  )}
                                  aria-hidden="true"
                                />
                              </span>
                              <div className="min-w-0 flex-1">
                                <a
                                  href={`#/app/knowledge/${item.id}`}
                                  className="block truncate text-sm font-medium text-foreground underline-offset-2 transition-colors duration-150 group-hover:text-brand-text hover:underline"
                                >
                                  {item.title}
                                </a>
                                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                                  {item.summary ?? TYPE_LABELS[item.contentType] ?? 'Item'}
                                  {item.project ? ` · ${item.project.name}` : ''}
                                </p>
                              </div>
                              <span className="noema-count shrink-0 text-[11px] text-muted-foreground">{timeAgo(item.createdAt)}</span>
                            </StaggerItem>
                          ))}
                        </Stagger>
                      </section>
                    )}
                  </>
                )}

                {/* Notification stream — the active tab's bucket, filtered */}
                {tab === 'primary' && typeFilter === 'all' && pipelineLive && rows.length > 0 && (
                  <hr className="noema-hr" aria-hidden="true" />
                )}
                {rows.length > 0 && (
                  <section aria-labelledby={section.id} className="space-y-3">
                    <SectionLabel id={section.id} icon={section.icon} iconClass={section.iconClass} count={rows.length}>
                      {section.label}
                    </SectionLabel>
                    <div className="noema-panel noema-scroll flex max-h-[28rem] flex-col gap-1 overflow-y-auto p-2">
                      {rows.map((n) => (
                        <NotificationRow key={n.id} n={n} onOpen={openNotification} />
                      ))}
                    </div>
                  </section>
                )}
              </>
            )}
          </motion.div>
        </AnimatePresence>
      )}
    </div>
  )
}
