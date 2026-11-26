// Noema marketing product page — v4 "Ink & Gold".
// Eyebrow + display hero, a sticky anchor sub-nav for the feature areas,
// alternating feature rows with framed UI sketches, a deep-dive bento for
// Ask / Library / Graph / Agents / Skills, and a dark final CTA panel.
'use client'

import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Bot,
  Check,
  FileCog,
  FileText,
  FolderTree,
  Inbox,
  Library,
  Link2,
  ListChecks,
  MessageSquareText,
  Network,
  Search,
  Sparkles,
  Users,
  Workflow,
} from 'lucide-react'

import {
  HoverGlow,
  Magnetic,
  Parallax,
  Reveal,
  SPRING,
  Stagger,
  StaggerItem,
  Tilt,
} from '@/components/noema/shared/motion'
import { cn } from '@/lib/utils'

/* ------------------------------------------------------------------ */
/* Local building blocks                                              */
/* ------------------------------------------------------------------ */

function Container({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn('mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-10', className)}>
      {children}
    </div>
  )
}

/** The four-point gold spark — decorative mark of understanding. */
function Spark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 12 12" fill="none" aria-hidden="true" className={className}>
      <path
        d="M6 0c.5 3.2 2.8 5.5 6 6-3.2.5-5.5 2.8-6 6-.5-3.2-2.8-5.5-6-6 3.2-.5 5.5-2.8 6-6Z"
        fill="currentColor"
      />
    </svg>
  )
}

/** Small framed sketch used as the visual half of each feature section. */
function Sketch({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="noema-sheen rounded-2xl">
      <div className="noema-topline noema-panel text-left noema-shadow-panel">
        <div className="flex items-center justify-between border-b px-4 py-2.5">
          <span className="noema-label">{label}</span>
          <span className="flex gap-1.5" aria-hidden="true">
            <span className="size-2 rounded-full bg-border" />
            <span className="size-2 rounded-full bg-border" />
            <span className="size-2 rounded-full bg-brand/70" />
          </span>
        </div>
        <div className="p-4 sm:p-5">{children}</div>
      </div>
    </div>
  )
}

function StatusDot({ tone }: { tone: 'ready' | 'processing' | 'approval' | 'pending' }) {
  const cls =
    tone === 'ready'
      ? 'bg-success'
      : tone === 'processing'
        ? 'noema-pulse bg-primary'
        : tone === 'approval'
          ? 'bg-warning'
          : 'bg-muted-foreground/40'
  return <span className={cn('size-1.5 shrink-0 rounded-full', cls)} aria-hidden="true" />
}

/* ------------------------------------------------------------------ */
/* Feature sketches                                                    */
/* ------------------------------------------------------------------ */

function CaptureSketch() {
  return (
    <Sketch label="Quick capture">
      <div className="noema-inset rounded-lg px-3.5 py-2.5 text-sm text-muted-foreground">
        Add a quick note…
      </div>
      <div className="mt-3 space-y-2">
        <div className="flex items-center justify-between gap-3 rounded-lg border bg-background px-3.5 py-2.5">
          <span className="truncate text-xs font-medium">Competitor pricing page</span>
          <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] text-muted-foreground">
            <StatusDot tone="processing" />
            Processing
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 rounded-lg border bg-background px-3.5 py-2.5">
          <span className="truncate text-xs font-medium">Q1 board deck.pdf</span>
          <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] text-muted-foreground">
            <StatusDot tone="ready" />
            Ready
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 rounded-lg border bg-background px-3.5 py-2.5">
          <span className="truncate text-xs font-medium">Note — pricing intuition</span>
          <span className="shrink-0 text-[11px] text-muted-foreground">Note</span>
        </div>
      </div>
    </Sketch>
  )
}

function ProcessingSketch() {
  return (
    <Sketch label="Processing — onboarding v2 spec">
      <ul className="space-y-3">
        {[
          ['Text extracted', 'ready'],
          ['Summary generated', 'ready'],
          ['Topics & entities', 'processing'],
        ].map(([label, tone]) => (
          <li key={label} className="flex items-center gap-3 text-xs font-medium">
            <StatusDot tone={tone as 'ready' | 'processing'} />
            {label}
            {tone === 'ready' ? (
              <Check className="ml-auto h-4 w-4 text-success" aria-hidden="true" />
            ) : (
              <span className="ml-auto text-[11px] font-normal text-muted-foreground">
                running
              </span>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap gap-1.5 border-t pt-4">
        {['Onboarding', 'Billing', 'Rollout'].map((topic) => (
          <span
            key={topic}
            className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
          >
            {topic}
          </span>
        ))}
      </div>
    </Sketch>
  )
}

function AnswersSketch() {
  return (
    <Sketch label="Ask Noema AI">
      <p className="text-xs font-medium">Which proposals mention revised pricing?</p>
      <div className="mt-3 space-y-2.5 text-xs leading-relaxed text-muted-foreground">
        <p>
          Two proposals revised pricing: the Acme renewal
          <span className="noema-cite" title="Acme renewal — proposal">
            1
          </span>{' '}
          introduced tiered seats, and the Northwind expansion
          <span className="noema-cite" title="Northwind expansion — proposal">
            2
          </span>{' '}
          added a volume discount.
        </p>
      </div>
      <div className="mt-4 flex flex-wrap gap-1.5 border-t pt-4">
        {['Acme renewal — proposal', 'Northwind expansion — proposal'].map((source) => (
          <span
            key={source}
            className="rounded-md border bg-muted px-2 py-0.5 text-[11px] text-muted-foreground"
          >
            {source}
          </span>
        ))}
      </div>
    </Sketch>
  )
}

function ContextSketch() {
  return (
    <Sketch label="Project — Product launch">
      <p className="text-xs leading-relaxed text-muted-foreground">
        14 knowledge items · 3 decisions
      </p>
      <ul className="mt-3 space-y-2">
        {[
          ['Launch checklist', 'Note'],
          ['Pricing decisions — Feb', 'Decision'],
          ['Customer interview — Maya', 'Meeting note'],
        ].map(([title, type]) => (
          <li
            key={title}
            className="flex items-center justify-between gap-3 rounded-lg border bg-background px-3.5 py-2.5"
          >
            <span className="truncate text-xs font-medium">{title}</span>
            <span className="shrink-0 rounded-md bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
              {type}
            </span>
          </li>
        ))}
      </ul>
    </Sketch>
  )
}

function TasksSketch() {
  const tasks: Array<{
    title: string
    priority: 'Urgent' | 'High' | 'Normal'
    due: string
    done: boolean
    assignee?: string
  }> = [
    { title: 'Draft the pricing brief', priority: 'High', due: 'Fri', assignee: 'M', done: false },
    { title: 'Update the onboarding copy', priority: 'Urgent', due: 'Today', done: false },
    { title: 'Review experiment results', priority: 'Normal', due: 'Mon', done: true },
  ]
  const priorityTone: Record<string, string> = {
    Urgent: 'bg-warning/10 text-warning',
    High: 'bg-brand-soft text-foreground',
    Normal: 'bg-muted text-muted-foreground',
  }
  return (
    <Sketch label="Tasks — this week">
      <ul className="space-y-2">
        {tasks.map((task) => (
          <li
            key={task.title}
            className="flex items-center gap-3 rounded-lg border bg-background px-3.5 py-2.5"
          >
            <span
              className={cn(
                'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                task.done
                  ? 'border-transparent bg-success text-white'
                  : 'border-border'
              )}
              aria-hidden="true"
            >
              {task.done ? <Check className="h-2.5 w-2.5" /> : null}
            </span>
            <span
              className={cn(
                'min-w-0 flex-1 truncate text-xs font-medium',
                task.done && 'text-muted-foreground'
              )}
            >
              {task.title}
            </span>
            {task.assignee ? (
              <span
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-[9px] font-bold text-primary-foreground"
                aria-hidden="true"
              >
                {task.assignee}
              </span>
            ) : null}
            <span
              className={cn(
                'shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium',
                priorityTone[task.priority]
              )}
            >
              {task.priority}
            </span>
            <span className="shrink-0 text-[11px] text-muted-foreground">{task.due}</span>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t pt-4">
        {['List', 'Board', 'Calendar'].map((view) => (
          <span
            key={view}
            className="rounded-md border bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground"
          >
            {view}
          </span>
        ))}
        <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-muted-foreground">
          <Link2 className="h-3 w-3" aria-hidden="true" />
          Q2 revenue review
        </span>
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
        AI-extracted from your notes and documents — open the source from any
        task.
      </p>
    </Sketch>
  )
}

function WorkflowSketch() {
  return (
    <Sketch label="Agent task — Weekly market brief">
      <ul className="space-y-2.5">
        {[
          ['Collect new sources', 'ready'],
          ['Draft summary with citations', 'ready'],
          ['Approve before sending', 'approval'],
          ['Send brief to the team', 'pending'],
        ].map(([label, tone]) => (
          <li key={label} className="flex items-center gap-3 text-xs font-medium">
            <StatusDot tone={tone as 'ready' | 'approval' | 'pending'} />
            {label}
          </li>
        ))}
      </ul>
      <p className="mt-4 border-t pt-3 text-[11px] leading-relaxed text-muted-foreground">
        Consequential actions pause for explicit approval.
      </p>
    </Sketch>
  )
}

function TeamSketch() {
  const roles = [
    ['Maya Chen', 'Owner'],
    ['Jonas Weber', 'Admin'],
    ['Priya Nair', 'Member'],
  ] as const
  return (
    <Sketch label="Workspace — Acme team">
      <div className="rounded-lg border bg-background">
        <div className="border-b px-3.5 py-2.5">
          <span className="text-xs font-medium">Acme — team workspace</span>
        </div>
        <ul className="divide-y">
          {roles.map(([name, role]) => (
            <li key={name} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
              <span className="text-xs font-medium">{name}</span>
              <span
                className={cn(
                  'shrink-0 rounded-md px-2 py-0.5 text-[11px]',
                  role === 'Owner'
                    ? 'bg-primary/10 text-brand-text'
                    : 'bg-muted text-muted-foreground'
                )}
              >
                {role}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
        Roles are enforced server-side, on every request.
      </p>
    </Sketch>
  )
}

/* ------------------------------------------------------------------ */
/* Feature definitions                                                 */
/* ------------------------------------------------------------------ */

type Feature = {
  id: string
  icon: typeof Inbox
  label: string
  title: string
  copy: string
  sketch: React.ReactNode
  /** Optional bullet sub-features, rendered under the copy. */
  points?: readonly string[]
}

const FEATURES: readonly Feature[] = [
  {
    id: 'capture',
    icon: Inbox,
    label: 'Capture',
    title: 'Everything lands in one place',
    copy: 'Save a quick note, a web page or a file in seconds. Notes stay notes; URLs and uploads are queued for asynchronous processing with a status you can watch — pending, processing, ready — and retry on failure. No filing system required up front.',
    sketch: <CaptureSketch />,
  },
  {
    id: 'processing',
    icon: FileCog,
    label: 'Knowledge processing',
    title: 'Content becomes understanding',
    copy: 'Behind the scenes, Noema AI extracts text, splits it into chunks, and generates summaries, topics and entities with AI. The generated understanding is editable if you want to refine it — and the original source is always preserved untouched.',
    sketch: <ProcessingSketch />,
  },
  {
    id: 'answers',
    icon: Search,
    label: 'Search & answers',
    title: 'Ask like you would a colleague',
    copy: 'Hybrid retrieval combines keyword matching with semantic reranking, so natural-language questions find what plain search misses. Answers are grounded in your workspace and carry numbered citations that open the underlying source.',
    sketch: <AnswersSketch />,
  },
  {
    id: 'context',
    icon: FolderTree,
    label: 'Context & relationships',
    title: 'Decisions stay connected to their context',
    copy: 'Projects group the knowledge, notes and decisions that belong together, and related items are surfaced automatically. When someone asks “why did we choose this?”, the answer is one query away — with the history attached.',
    sketch: <ContextSketch />,
  },
  {
    id: 'tasks',
    icon: ListChecks,
    label: 'Tasks & action items',
    title: 'Knowledge becomes executable work',
    copy: 'Noema AI reads what you capture and proposes the action items inside it — decisions get owners, research gets follow-ups. Accept, adjust, and finish the work in the same workspace, with the source always one click away.',
    points: [
      'AI action extraction from any note, document, or page',
      'List, Board, and Calendar views with drag-and-drop',
      'Priorities, due dates, and assignees',
      'Full traceability — every task links to its source knowledge',
    ],
    sketch: <TasksSketch />,
  },
  {
    id: 'workflows',
    icon: Workflow,
    label: 'Agentic workflows',
    title: 'Delegate the work, keep the oversight',
    copy: 'Hand bounded tasks to agents: a weekly brief, a source sweep, a summary run. Every task starts from a plan you can read, executes step by step with a strict tool allowlist, and pauses for approval when an action is consequential. Every step is recorded, so output is verifiable.',
    sketch: <WorkflowSketch />,
  },
  {
    id: 'team',
    icon: Users,
    label: 'Team knowledge',
    title: 'Shared knowledge, clear boundaries',
    copy: 'Team workspaces give everyone a shared layer with owner, admin and member roles enforced on every request. Personal workspaces stay private to their owner, and activity in shared spaces carries per-member attribution.',
    sketch: <TeamSketch />,
  },
]

const FEATURE_ANCHORS = [
  ...FEATURES.map((f) => ({ id: f.id, label: f.label })),
  { id: 'deep-dive', label: 'Deep dive' },
] as const

/* ------------------------------------------------------------------ */
/* Sticky sub-nav — anchor tabs for the feature areas                  */
/* ------------------------------------------------------------------ */

function FeatureNav({
  active,
  onSelect,
}: {
  active: string
  onSelect: (id: string) => void
}) {
  return (
    <div className="sticky top-16 z-30 border-b bg-background/85 backdrop-blur-xl">
      <Container>
        <nav
          aria-label="Product feature areas"
          className="noema-scroll flex gap-1 overflow-x-auto py-2.5"
        >
          {FEATURE_ANCHORS.map((anchor) => {
            const isActive = active === anchor.id
            return (
              <button
                key={anchor.id}
                type="button"
                onClick={() => onSelect(anchor.id)}
                aria-current={isActive ? 'true' : undefined}
                className={cn(
                  'noema-press relative shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'text-primary-foreground'
                    : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                )}
              >
                {isActive && (
                  <motion.span
                    layoutId="product-feature-pill"
                    className="absolute inset-0 rounded-full bg-primary"
                    transition={SPRING}
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-[1]">{anchor.label}</span>
              </button>
            )
          })}
        </nav>
      </Container>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Deep-dive bento — Ask / Library / Graph / Agents / Skills           */
/* ------------------------------------------------------------------ */

function DeepAskVisual() {
  return (
    <div className="space-y-2 rounded-xl border bg-muted/50 p-3.5">
      <p className="text-[11px] font-medium text-foreground">What did we decide about pricing?</p>
      <p className="border-l-2 border-brand pl-2.5 text-[11px] leading-relaxed text-muted-foreground">
        Tiered seats were introduced in the Acme renewal
        <span className="noema-cite" title="Acme renewal — proposal">1</span>.
      </p>
    </div>
  )
}

function DeepLibraryVisual() {
  return (
    <div className="space-y-1.5">
      {[
        ['Q2 revenue review.pdf', 'ready'],
        ['Competitor pricing page', 'processing'],
        ['Note — pricing intuition', 'pending'],
      ].map(([title, tone]) => (
        <div
          key={title}
          className="flex items-center justify-between gap-2.5 rounded-lg border bg-muted/50 px-3 py-2 text-[11px] font-medium"
        >
          <span className="flex min-w-0 items-center gap-2">
            <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="truncate">{title}</span>
          </span>
          <StatusDot tone={tone as 'ready' | 'processing' | 'pending'} />
        </div>
      ))}
    </div>
  )
}

function DeepGraphVisual() {
  return (
    <svg viewBox="0 0 220 96" className="w-full" aria-hidden="true">
      <path d="M40 72 C 80 70, 62 30, 110 32 S 160 62, 190 26" fill="none" stroke="var(--border)" strokeWidth="1.5" />
      <path d="M40 72 C 80 70, 62 30, 110 32 S 160 62, 190 26" fill="none" stroke="var(--brand)" strokeWidth="1.5" className="noema-flow" />
      <path d="M56 48 C 96 50, 124 84, 182 76" fill="none" stroke="var(--border)" strokeWidth="1.5" />
      <circle cx="40" cy="72" r="6" fill="var(--brand)" stroke="var(--card)" strokeWidth="2.5" />
      <circle cx="110" cy="32" r="6" fill="var(--brand)" stroke="var(--card)" strokeWidth="2.5" />
      <circle cx="190" cy="26" r="6" fill="var(--brand)" stroke="var(--card)" strokeWidth="2.5" />
      <circle cx="56" cy="48" r="4.5" fill="var(--muted-foreground)" opacity="0.55" />
      <circle cx="182" cy="76" r="4.5" fill="var(--muted-foreground)" opacity="0.55" />
    </svg>
  )
}

function DeepAgentsVisual() {
  return (
    <div className="space-y-1.5">
      {[
        { label: 'Collect new sources', done: true },
        { label: 'Send brief → needs approval', done: false },
      ].map((s) => (
        <div
          key={s.label}
          className="flex items-center gap-2.5 rounded-lg border bg-muted/50 px-3 py-2 text-[11px]"
        >
          <span
            className={cn(
              'flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border',
              s.done ? 'border-transparent bg-success text-white' : 'border-border bg-card'
            )}
            aria-hidden="true"
          >
            {s.done && <Check className="h-2 w-2" />}
          </span>
          <span className={cn('truncate', s.done ? 'text-muted-foreground' : 'font-medium text-foreground')}>
            {s.label}
          </span>
        </div>
      ))}
      <div className="flex items-center justify-between rounded-lg border border-brand-deep/30 bg-brand-soft/60 px-3 py-2">
        <span className="text-[10px] font-semibold text-foreground">Approve before it runs</span>
        <span className="rounded-md bg-primary px-1.5 py-0.5 text-[9px] font-bold text-primary-foreground">
          Review
        </span>
      </div>
    </div>
  )
}

function DeepSkillsVisual() {
  return (
    <div className="flex flex-wrap gap-1.5">
      {[
        { name: '/analyst', on: true },
        { name: '/brief-writer', on: true },
        { name: '/skeptic', on: false },
      ].map((s) => (
        <span
          key={s.name}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold',
            s.on
              ? 'border-brand-deep/30 bg-brand-soft text-foreground'
              : 'border-border bg-muted/50 text-muted-foreground'
          )}
        >
          {s.name}
          <span
            className={cn('size-1.5 rounded-full', s.on ? 'bg-brand-deep' : 'bg-muted-foreground/40')}
            aria-hidden="true"
          />
        </span>
      ))}
    </div>
  )
}

const DEEP_DIVE = [
  {
    icon: MessageSquareText,
    title: 'Ask Noema AI',
    copy: 'Grounded answers with citations. Ask like you would a colleague — every claim links to the source it came from.',
    visual: <DeepAskVisual />,
    className: 'lg:col-span-3',
  },
  {
    icon: Library,
    title: 'Knowledge library',
    copy: 'Notes, files and pages — understood. Everything you capture is summarized, queryable, and preserved untouched.',
    visual: <DeepLibraryVisual />,
    className: 'lg:col-span-3',
  },
  {
    icon: Network,
    title: 'Knowledge graph',
    copy: 'See how everything connects. Entities and relations, extracted automatically as you capture.',
    visual: <DeepGraphVisual />,
    className: 'lg:col-span-2',
  },
  {
    icon: Bot,
    title: 'Agents',
    copy: 'Delegate work, keep the oversight. Bounded workflows with readable plans and approvals.',
    visual: <DeepAgentsVisual />,
    className: 'lg:col-span-2',
  },
  {
    icon: Sparkles,
    title: 'Skills',
    copy: 'Specialist capabilities on demand. Reusable instruction presets, picked with a single “/”.',
    visual: <DeepSkillsVisual />,
    className: 'lg:col-span-2',
  },
] as const

function DeepDiveSection() {
  return (
    <section id="deep-dive" className="scroll-mt-32 border-y bg-card py-24 sm:py-32">
      <Container>
        <Reveal className="max-w-2xl">
          <p className="noema-label flex items-center gap-2.5">
            <span className="h-px w-6 bg-brand-deep/60" aria-hidden="true" />
            Deep dive
          </p>
          <h2 className="noema-display mt-4 text-3xl text-foreground sm:text-4xl lg:text-[2.6rem]">
            Five surfaces, <span className="noema-mark">one system</span>
          </h2>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">
            Every area of the product reads and writes the same knowledge layer —
            what you capture in one surface becomes context in all the others.
          </p>
        </Reveal>
        <Stagger className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-6" gap={0.06}>
          {DEEP_DIVE.map((item) => (
            <StaggerItem key={item.title} className={item.className}>
              <HoverGlow className="bento-card noema-sheen flex h-full flex-col p-6">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-soft text-foreground noema-shadow-soft">
                  <item.icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </div>
                <h3 className="mt-4 text-base font-bold tracking-tight text-foreground">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{item.copy}</p>
                <div className="mt-auto pt-5">{item.visual}</div>
              </HoverGlow>
            </StaggerItem>
          ))}
        </Stagger>
      </Container>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function ProductPage() {
  const [active, setActive] = useState<string>(FEATURE_ANCHORS[0].id)

  useEffect(() => {
    const onScroll = () => {
      const probe = window.innerHeight * 0.35
      let current = FEATURE_ANCHORS[0].id
      for (const anchor of FEATURE_ANCHORS) {
        const el = document.getElementById(anchor.id)
        if (el && el.getBoundingClientRect().top <= probe) current = anchor.id
      }
      setActive(current)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <>
      {/* Hero */}
      <section className="noema-grain relative overflow-hidden border-b">
        <div aria-hidden="true" className="noema-mesh absolute inset-0" />
        <div aria-hidden="true" className="noema-grid noema-grid-fade absolute inset-0" />
        <Parallax strength={30} className="pointer-events-none absolute inset-0">
          <Spark className="noema-float absolute left-[10%] top-[24%] hidden h-5 w-5 text-brand/60 lg:block" />
          <Spark className="noema-float-slow absolute right-[12%] top-[30%] hidden h-3.5 w-3.5 text-brand-deep/40 lg:block" />
        </Parallax>
        <Container className="relative z-[2] py-20 sm:py-28">
          <Reveal className="max-w-3xl">
            <p className="noema-label inline-flex items-center gap-2 rounded-full border bg-card px-3.5 py-1.5 noema-shadow-soft">
              <span className="noema-dot" aria-hidden="true" />
              Product
            </p>
            <h1 className="noema-display-sm mt-6 text-4xl text-foreground sm:text-5xl lg:text-6xl">
              The complete{' '}
              <span className="noema-mark noema-mark-animate">knowledge system</span>
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              Noema AI pairs a knowledge layer you can actually query with agents
              that act on it. Capture, understanding, retrieval and execution —
              one workspace, one loop.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Magnetic maxShift={8}>
                <a href="#/sign-up" className="btn-3d-ink noema-press noema-ripple h-11 px-6 text-sm">
                  Start free
                </a>
              </Magnetic>
              <a href="#/how-it-works" className="btn-3d-outline noema-press noema-ripple h-11 px-6 text-sm">
                How it works
              </a>
            </div>
          </Reveal>
        </Container>
      </section>

      {/* Sticky sub-nav */}
      <FeatureNav active={active} onSelect={scrollTo} />

      {/* Feature sections */}
      {FEATURES.map((feature, index) => (
        <section
          key={feature.id}
          id={feature.id}
          className={cn('scroll-mt-32 py-16 sm:py-24', index > 0 && 'border-t')}
        >
          <Container>
            <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
              <Reveal className={cn(index % 2 === 1 && 'lg:order-2')}>
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft noema-shadow-soft">
                    <feature.icon className="h-5 w-5 text-foreground" aria-hidden="true" />
                  </span>
                  <p className="noema-label">{feature.label}</p>
                </div>
                <h2 className="noema-display-sm mt-5 text-2xl text-foreground sm:text-3xl">
                  {feature.title}
                </h2>
                <p className="mt-4 text-base leading-relaxed text-muted-foreground">
                  {feature.copy}
                </p>
                {feature.points ? (
                  <ul className="mt-5 space-y-2.5">
                    {feature.points.map((point) => (
                      <li key={point} className="flex items-start gap-2.5 text-sm">
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-soft">
                          <Check className="h-3 w-3 text-foreground" aria-hidden="true" />
                        </span>
                        <span className="leading-relaxed text-muted-foreground">{point}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </Reveal>
              <Reveal delay={0.1} className={cn(index % 2 === 1 && 'lg:order-1')}>
                <Tilt max={3}>{feature.sketch}</Tilt>
              </Reveal>
            </div>
          </Container>
        </section>
      ))}

      {/* Deep-dive bento */}
      <DeepDiveSection />

      {/* End CTA — dark ink panel */}
      <section className="px-4 py-24 pb-10 sm:px-6 sm:py-32 lg:px-10">
        <div className="noema-dark noema-grain relative mx-auto max-w-7xl overflow-hidden rounded-[2rem] bg-background text-foreground noema-shadow-pop">
          <div
            aria-hidden="true"
            className="noema-dots absolute inset-0 opacity-40 [mask-image:radial-gradient(50rem_26rem_at_50%_100%,black,transparent)]"
          />
          <div
            aria-hidden="true"
            className="absolute -bottom-48 left-1/2 h-[26rem] w-[46rem] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,var(--brand),transparent)] opacity-[0.09]"
          />
          <Spark className="noema-spin-slow absolute top-10 right-10 hidden h-20 w-20 text-brand/50 lg:block" />
          <Container className="relative z-[2] py-20 text-center sm:py-24">
            <Reveal>
              <h2 className="noema-display mx-auto max-w-2xl text-3xl text-foreground sm:text-4xl">
                See it with your <span className="noema-mark">own knowledge.</span>
              </h2>
            </Reveal>
            <Reveal delay={0.08}>
              <p className="mx-auto mt-4 max-w-lg text-base leading-relaxed text-muted-foreground">
                The fastest way to understand Noema AI is to point it at something
                you’re working on.
              </p>
            </Reveal>
            <Reveal delay={0.14}>
              <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <a href="#/sign-up" className="btn-3d noema-press noema-ripple h-12 px-8 text-[15px]">
                  Start with Noema AI
                </a>
                <a href="#/how-it-works" className="btn-3d-cream noema-press noema-ripple h-12 px-8 text-[15px]">
                  How it works
                </a>
              </div>
            </Reveal>
          </Container>
        </div>
      </section>
    </>
  )
}
