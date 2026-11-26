// Noema marketing home page — v4 "Ink & Gold".
// Warm porcelain canvas, ink typography, hairline structure and one confident
// gold accent. Narrative: hero + workspace mockup → capture marquee →
// problem/solution → bento of the seven movements → the three-step loop →
// dark graph & agents section → honest stat band → use cases → pricing →
// FAQ → final CTA. Motion is framer-motion (in-view reveals, scroll parallax)
// with CSS keyframes for ambient loops.
'use client'

import { useRef } from 'react'
import { motion, useScroll, useTransform } from 'framer-motion'
import {
  ArrowRight,
  Bot,
  Check,
  Download,
  FileSignature,
  FileSpreadsheet,
  FileText,
  FileType,
  Globe,
  Image as ImageIcon,
  Library,
  Link2,
  ListChecks,
  MessageSquareText,
  Network,
  Presentation,
  Quote,
  Receipt,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  StickyNote,
  Upload,
  User,
  Workflow,
  X,
} from 'lucide-react'

import { NoemaMark, NoemaMascot } from '@/components/noema/shared/logo'
import {
  AnimatedNumber,
  EASE,
  FadeIn,
  HoverGlow,
  Magnetic,
  Parallax,
  Reveal,
  Stagger,
  StaggerItem,
  Tilt,
  Typewriter,
  WordReveal,
} from '@/components/noema/shared/motion'
import { ProductHuntBadge } from '@/components/noema/shared/product-hunt-badge'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { cn } from '@/lib/utils'

/* ------------------------------------------------------------------ */
/* Local building blocks (shared rhythm across the page)               */
/* ------------------------------------------------------------------ */

function Container({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn('mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-10', className)}>
      {children}
    </div>
  )
}

function SectionHeading({
  label,
  title,
  copy,
  className,
  dark = false,
  center = false,
}: {
  label: string
  title: React.ReactNode
  copy?: string
  className?: string
  dark?: boolean
  center?: boolean
}) {
  return (
    <Reveal className={cn('max-w-2xl', center && 'mx-auto text-center', className)}>
      <p className={cn('noema-label flex items-center gap-2.5', center && 'justify-center')}>
        <span
          className={cn('h-px w-6', dark ? 'bg-brand/70' : 'bg-brand-deep/60')}
          aria-hidden="true"
        />
        {label}
      </p>
      <h2
        className={cn(
          'noema-display mt-4 text-3xl text-foreground sm:text-4xl lg:text-[2.6rem]',
          dark && 'text-foreground'
        )}
      >
        {title}
      </h2>
      {copy ? (
        <p className="mt-4 text-base leading-relaxed text-muted-foreground">{copy}</p>
      ) : null}
    </Reveal>
  )
}

/** The four-point gold spark — Noema's decorative mark of understanding. */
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

/* ------------------------------------------------------------------ */
/* 1 — Hero                                                            */
/* ------------------------------------------------------------------ */

/** Ambient gold sparks drifting over the hero (decorative). */
function HeroSparks() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[1]">
      <Spark className="noema-float absolute left-[7%] top-[16%] h-4 w-4 text-brand/70" />
      <Spark className="noema-float-slow absolute right-[9%] top-[13%] h-6 w-6 text-brand/50" />
      <Spark className="noema-float absolute left-[18%] top-[46%] h-3 w-3 text-brand-deep/40 [animation-delay:1.4s]" />
      <Spark className="noema-float-slow absolute right-[20%] top-[40%] h-3.5 w-3.5 text-brand/45 [animation-delay:0.8s]" />
      <Spark className="noema-float absolute left-[42%] top-[9%] h-2.5 w-2.5 text-brand-deep/30 [animation-delay:2.1s]" />
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* 2 — Hero product visual — the Noema workspace, honestly drawn        */
/* ------------------------------------------------------------------ */

const MOCK_NAV = [
  { icon: MessageSquareText, label: 'Ask', active: true },
  { icon: Library, label: 'Library', active: false },
  { icon: Network, label: 'Graph', active: false },
  { icon: Bot, label: 'Agents', active: false },
  { icon: Sparkles, label: 'Skills', active: false },
] as const

const MOCK_KNOWLEDGE = [
  { icon: FileText, title: 'Q2 revenue review', meta: 'PDF · Ready' },
  { icon: Quote, title: 'Customer interview — Maya', meta: 'Meeting note' },
  { icon: StickyNote, title: 'Pricing intuition', meta: 'Quick note' },
] as const

function TypingDots() {
  return (
    <span className="inline-flex items-center gap-1" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="noema-pulse size-1.5 rounded-full bg-brand-deep/70"
          style={{ animationDelay: `${i * 0.25}s` }}
        />
      ))}
    </span>
  )
}

function WorkspaceMock() {
  return (
    <div className="noema-topline relative overflow-hidden rounded-2xl border bg-card text-left noema-shadow-pop">
      {/* Gold aurora — a slow band of light sweeping across the frame */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[3] overflow-hidden">
        <div className="noema-aurora absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-brand/[0.07] to-transparent" />
      </div>

      {/* Browser chrome */}
      <div className="relative flex items-center gap-3 border-b bg-muted/60 px-4 py-2.5">
        <span className="flex gap-1.5" aria-hidden="true">
          <span className="h-2.5 w-2.5 rounded-full bg-[#e8b7b3]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#f0dc9f]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#b6d4b0]" />
        </span>
        <span className="mx-auto flex w-full max-w-xs items-center justify-center gap-1.5 rounded-full border bg-card px-3 py-1 text-[11px] text-muted-foreground">
          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
          noema.ai/app/ask
        </span>
        <span className="w-10" aria-hidden="true" />
      </div>

      <div className="relative grid sm:grid-cols-[3.5rem_1fr] lg:grid-cols-[12.5rem_1fr]">
        {/* Mini sidebar */}
        <aside
          className="hidden flex-col gap-1 border-r bg-muted/30 p-2.5 sm:flex"
          aria-hidden="true"
        >
          <span className="mb-2 flex items-center gap-2 rounded-lg px-2 py-1.5">
            <NoemaMark size={18} />
            <span className="hidden text-xs font-bold tracking-tight text-foreground lg:inline">
              Noema AI
            </span>
          </span>
          {MOCK_NAV.map((item) => (
            <span
              key={item.label}
              className={cn(
                'flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-xs font-medium',
                item.active
                  ? 'bg-brand-soft text-foreground'
                  : 'text-muted-foreground'
              )}
            >
              <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden lg:inline">{item.label}</span>
            </span>
          ))}
          <span className="mt-auto hidden items-center gap-2 rounded-lg border bg-card px-2 py-1.5 lg:flex">
            <span className="noema-dot" data-tone="success" />
            <span className="text-[10px] font-medium text-muted-foreground">
              Maya&apos;s workspace
            </span>
          </span>
        </aside>

        {/* Main column */}
        <div className="min-w-0 space-y-5 p-4 sm:p-6">
          {/* Question — right-aligned, like a real chat exchange */}
          <div className="flex justify-end">
            <p className="max-w-[85%] rounded-2xl rounded-br-md bg-accent px-4 py-2.5 text-sm font-medium text-foreground">
              What did we decide about onboarding?
            </p>
          </div>

          {/* Thinking state — live gold orbit, shimmer + typing dots */}
          <div className="noema-ring-live inline-flex items-center gap-2.5 rounded-full border bg-card/90 px-3.5 py-1.5">
            <TypingDots />
            <p className="noema-shimmer text-xs font-semibold">Reading 3 sources…</p>
          </div>

          {/* Answer with inline citations */}
          <div className="space-y-3 border-l-2 border-brand pl-4 text-sm leading-relaxed text-muted-foreground sm:pl-5">
            <p>
              You decided to shorten onboarding to three steps and defer billing
              setup until launch. The change was proposed in the March team sync
              <span className="noema-cite" title="Team sync — March 12">
                1
              </span>
              , then finalized with rollout owners assigned in the onboarding
              decision record
              <span className="noema-cite" title="Onboarding v2 — decision record">
                2
              </span>
              .
            </p>
            <p>
              Open questions remain on the activation email copy — no decision
              has been recorded yet.
            </p>
          </div>

          {/* Sources */}
          <div>
            <p className="noema-label mb-2.5">Sources</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="noema-inset flex items-center gap-3 rounded-lg px-3.5 py-3">
                <span className="noema-cite" aria-hidden="true">1</span>
                <span className="min-w-0">
                  <span className="block truncate text-xs font-medium text-foreground">
                    Team sync — March 12
                  </span>
                  <span className="mt-0.5 block text-[11px] text-muted-foreground">Meeting note</span>
                </span>
              </div>
              <div className="noema-inset flex items-center gap-3 rounded-lg px-3.5 py-3">
                <span className="noema-cite" aria-hidden="true">2</span>
                <span className="min-w-0">
                  <span className="block truncate text-xs font-medium text-foreground">
                    Onboarding v2 — decision record
                  </span>
                  <span className="mt-0.5 block text-[11px] text-muted-foreground">Decision</span>
                </span>
              </div>
            </div>
          </div>

          {/* Knowledge cards */}
          <div>
            <p className="noema-label mb-2.5">Recent knowledge</p>
            <div className="grid gap-2 sm:grid-cols-3">
              {MOCK_KNOWLEDGE.map((item) => (
                <div key={item.title} className="noema-inset flex items-center gap-2.5 px-3 py-2.5">
                  <item.icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-medium text-foreground">
                      {item.title}
                    </span>
                    <span className="mt-0.5 block text-[10px] text-muted-foreground">
                      {item.meta}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Composer */}
          <div className="flex items-center gap-2 rounded-xl border bg-muted/60 px-3 py-2">
            <Sparkles className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="flex-1 truncate text-sm text-muted-foreground">
              Ask anything about your workspace…
            </span>
            <span
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground"
              aria-hidden="true"
            >
              <ArrowRight className="h-4 w-4" />
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

/* Floating proof chips orbiting the hero mock (decorative, desktop only) */
function HeroFloatingChips() {
  return (
    <>
      <div
        className="noema-float noema-shadow-lift absolute -left-6 top-16 hidden items-center gap-2.5 rounded-2xl border bg-card px-4 py-3 xl:flex"
        aria-hidden="true"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-soft">
          <ScanSearch className="h-4 w-4 text-foreground" />
        </span>
        <span>
          <span className="block text-xs font-semibold text-foreground">Hybrid retrieval</span>
          <span className="block text-[11px] text-muted-foreground">semantic + full-text</span>
        </span>
      </div>
      <div
        className="noema-float-slow noema-shadow-lift absolute -right-8 bottom-24 hidden items-center gap-2.5 rounded-2xl border bg-card px-4 py-3 xl:flex"
        aria-hidden="true"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-soft">
          <Quote className="h-4 w-4 text-foreground" />
        </span>
        <span>
          <span className="block text-xs font-semibold text-foreground">Every claim cited</span>
          <span className="block text-[11px] text-muted-foreground">answers open the source</span>
        </span>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ */
/* 3 — Capture marquee                                                 */
/* ------------------------------------------------------------------ */

const CAPTURE_FORMATS = [
  { icon: FileText, label: 'PDF' },
  { icon: FileType, label: 'DOCX' },
  { icon: FileSpreadsheet, label: 'XLSX' },
  { icon: FileSpreadsheet, label: 'CSV' },
  { icon: Presentation, label: 'PPTX' },
  { icon: Globe, label: 'Web pages' },
  { icon: StickyNote, label: 'Quick notes' },
  { icon: ImageIcon, label: 'JPG · PNG' },
  { icon: Receipt, label: 'Invoices' },
  { icon: FileSignature, label: 'Contracts' },
  { icon: Link2, label: 'Links' },
  { icon: Library, label: 'Research' },
] as const

function CaptureMarquee() {
  const items = [...CAPTURE_FORMATS, ...CAPTURE_FORMATS]
  return (
    <section aria-label="Capture formats" className="border-y bg-card/60 py-7">
      <p className="mb-5 text-center text-xs font-semibold tracking-[0.14em] text-muted-foreground uppercase">
        Everything you throw at it — captured, understood, remembered
      </p>
      <div className="noema-marquee-mask overflow-hidden">
        <div className="noema-marquee items-center gap-3 pr-3">
          {items.map((item, i) => (
            <span
              key={`${item.label}-${i}`}
              className="flex shrink-0 items-center gap-2 rounded-full border bg-card px-4 py-2 text-sm font-medium text-foreground noema-shadow-soft"
            >
              <item.icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              {item.label}
            </span>
          ))}
        </div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* 4 — Bento visuals (mini UI fragments)                               */
/* ------------------------------------------------------------------ */

function BentoVisualAsk() {
  return (
    <div className="space-y-3 rounded-xl border bg-muted/50 p-4">
      <div className="flex justify-end">
        <p className="rounded-xl rounded-br-sm bg-accent px-3 py-1.5 text-xs font-medium">
          Draft the pricing change brief
        </p>
      </div>
      <div className="space-y-2 border-l-2 border-brand pl-3 text-xs leading-relaxed text-muted-foreground">
        <p>
          Based on the Q2 revenue review<span className="noema-cite">1</span> and the pricing
          experiment results<span className="noema-cite">2</span>, here is the brief…
        </p>
      </div>
      <div className="flex gap-2">
        <span className="noema-inset flex items-center gap-1.5 rounded-md px-2 py-1 text-[10px] font-medium text-foreground">
          <span className="noema-cite" aria-hidden="true">1</span> Q2 revenue review.pdf
        </span>
        <span className="noema-inset flex items-center gap-1.5 rounded-md px-2 py-1 text-[10px] font-medium text-foreground">
          <span className="noema-cite" aria-hidden="true">2</span> Pricing experiment
        </span>
      </div>
    </div>
  )
}

function BentoVisualCapture() {
  return (
    <div className="flex flex-wrap gap-2">
      {['strategy.pdf', 'meeting-notes', 'invoice-042.pdf', 'research.md', 'link → noema.ai'].map(
        (f, i) => (
          <motion.span
            key={f}
            className="flex items-center gap-1.5 rounded-lg border bg-card px-2.5 py-1.5 text-[11px] font-medium text-foreground noema-shadow-soft"
            initial={{ opacity: 0, y: 10, scale: 0.94 }}
            whileInView={{ opacity: 1, y: 0, scale: 1 }}
            viewport={{ once: true }}
            transition={{ delay: 0.15 + i * 0.09, duration: 0.5, ease: EASE }}
          >
            <Upload className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
            {f}
          </motion.span>
        )
      )}
    </div>
  )
}

function BentoVisualGraph() {
  return (
    <div className="flex flex-1 items-center">
      <svg viewBox="0 0 260 120" className="w-full" aria-hidden="true">
        <path d="M40 90 C 90 88, 70 40, 120 42 S 180 80, 220 34" fill="none" stroke="var(--border)" strokeWidth="1.5" />
        <path d="M40 90 C 90 88, 70 40, 120 42 S 180 80, 220 34" fill="none" stroke="var(--brand)" strokeWidth="1.5" className="noema-flow" />
        <path d="M60 60 C 110 62, 140 100, 210 92" fill="none" stroke="var(--border)" strokeWidth="1.5" />
        <path d="M60 60 C 110 62, 140 100, 210 92" fill="none" stroke="var(--brand)" strokeWidth="1.5" className="noema-flow" />
        <circle cx="40" cy="90" r="7" fill="var(--brand)" stroke="var(--card)" strokeWidth="2.5" />
        <circle cx="120" cy="42" r="7" fill="var(--brand)" stroke="var(--card)" strokeWidth="2.5" />
        <circle cx="220" cy="34" r="7" fill="var(--brand)" stroke="var(--card)" strokeWidth="2.5" />
        <circle cx="60" cy="60" r="5.5" fill="var(--muted-foreground)" opacity="0.55" />
        <circle cx="210" cy="92" r="5.5" fill="var(--muted-foreground)" opacity="0.55" />
      </svg>
    </div>
  )
}

function BentoVisualAgent() {
  return (
    <div className="space-y-2">
      {[
        { label: 'Gather the Q2 numbers', done: true },
        { label: 'Draft the summary', done: true },
        { label: 'Create the report → needs approval', done: false },
      ].map((s) => (
        <div
          key={s.label}
          className="flex items-center gap-2.5 rounded-lg border bg-muted/50 px-3 py-2 text-xs"
        >
          <span
            className={cn(
              'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
              s.done ? 'border-transparent bg-success text-white' : 'border-border bg-card'
            )}
            aria-hidden="true"
          >
            {s.done && <Check className="h-2.5 w-2.5" />}
          </span>
          <span className={cn('truncate', s.done ? 'text-muted-foreground' : 'font-medium text-foreground')}>
            {s.label}
          </span>
        </div>
      ))}
      <div className="flex items-center justify-between rounded-lg border border-brand-deep/30 bg-brand-soft/60 px-3 py-2">
        <span className="text-[11px] font-semibold text-foreground">Approve before it runs</span>
        <span className="rounded-md bg-primary px-2 py-0.5 text-[10px] font-bold text-primary-foreground">
          Review
        </span>
      </div>
    </div>
  )
}

function BentoVisualMemory() {
  return (
    <div className="space-y-2">
      {['that invoice from ~March', 'the PDF about pricing', 'what Sarah said on Q2'].map((q) => (
        <div
          key={q}
          className="flex items-center gap-2.5 rounded-lg border border-border bg-card px-3 py-2 text-xs text-muted-foreground"
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-brand" aria-hidden="true" />
          <span className="truncate">“{q}”</span>
          <ArrowRight className="ml-auto h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        </div>
      ))}
    </div>
  )
}

function BentoVisualSkills() {
  return (
    <div className="space-y-2">
      {[
        { name: '/analyst', desc: 'Numbers first, caveats included', on: true },
        { name: '/brief-writer', desc: 'Executive tone, one page', on: true },
        { name: '/skeptic', desc: 'Challenge every claim', on: false },
      ].map((s) => (
        <div
          key={s.name}
          className="flex items-center gap-2.5 rounded-lg border bg-muted/50 px-3 py-2 text-xs"
        >
          <span className="shrink-0 rounded-md bg-brand-soft px-1.5 py-0.5 text-[11px] font-bold text-foreground">
            {s.name}
          </span>
          <span className="truncate text-[11px] text-muted-foreground">{s.desc}</span>
          <span
            className={cn(
              'ml-auto flex h-4 w-7 shrink-0 items-center rounded-full border px-0.5',
              s.on ? 'justify-end border-brand-deep/40 bg-brand' : 'justify-start border-border bg-muted'
            )}
            aria-hidden="true"
          >
            <span className="size-3 rounded-full bg-card shadow-sm" />
          </span>
        </div>
      ))}
    </div>
  )
}

/** Mini board mock for the Tasks card — statuses, priorities, sources. */
const MOCK_TASK_BOARD = [
  {
    column: 'To do',
    tasks: [
      { title: 'Draft the pricing brief', meta: 'High · Fri', source: 'Q2 revenue review', done: false },
      { title: 'Send Maya a summary', meta: 'Normal · Mon', source: 'Team sync — Mar 12', done: false },
    ],
  },
  {
    column: 'In progress',
    tasks: [
      { title: 'Update onboarding copy', meta: 'Urgent · Thu', source: 'Onboarding v2', done: false },
    ],
  },
  {
    column: 'Done',
    tasks: [
      { title: 'Review experiment results', meta: 'Completed', source: 'Pricing experiment', done: true },
    ],
  },
] as const

function BentoVisualTasks() {
  return (
    <div className="w-full space-y-3 rounded-xl border bg-muted/50 p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="noema-label">This week</p>
        <span
          className="flex shrink-0 items-center gap-0.5 rounded-full border bg-card p-0.5 text-[10px] font-medium"
          aria-hidden="true"
        >
          <span className="px-2 py-0.5 text-muted-foreground">List</span>
          <span className="rounded-full bg-brand-soft px-2 py-0.5 text-foreground">Board</span>
          <span className="px-2 py-0.5 text-muted-foreground">Calendar</span>
        </span>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        {MOCK_TASK_BOARD.map((col) => (
          <div key={col.column} className="space-y-2">
            <p className="flex items-center justify-between px-1 text-[11px] font-semibold text-foreground">
              {col.column}
              <span className="noema-count text-[10px] font-medium text-muted-foreground">
                {col.tasks.length}
              </span>
            </p>
            {col.tasks.map((task) => (
              <div key={task.title} className="rounded-lg border bg-card px-3 py-2">
                <div className="flex items-center gap-2.5">
                  <span
                    className={cn(
                      'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                      task.done
                        ? 'border-transparent bg-success text-white'
                        : 'border-border bg-card'
                    )}
                    aria-hidden="true"
                  >
                    {task.done && <Check className="h-2.5 w-2.5" />}
                  </span>
                  <span
                    className={cn(
                      'truncate text-xs',
                      task.done ? 'text-muted-foreground' : 'font-medium text-foreground'
                    )}
                  >
                    {task.title}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                  <span className="shrink-0 font-medium">{task.meta}</span>
                  <span aria-hidden="true">·</span>
                  <Link2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">{task.source}</span>
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

function BentoCard({
  className,
  icon: Icon,
  kicker,
  title,
  copy,
  children,
  dark = false,
}: {
  className?: string
  icon: typeof Library
  kicker: string
  title: string
  copy: string
  children?: React.ReactNode
  dark?: boolean
}) {
  return (
    <StaggerItem className={className}>
      <HoverGlow
        className={cn(
          'bento-card noema-sheen flex h-full flex-col p-6 sm:p-7',
          dark && 'noema-dark bento-card-dark border'
        )}
      >
        <div
          className={cn(
            'flex h-9 w-9 items-center justify-center rounded-lg noema-shadow-soft',
            dark ? 'bg-brand text-ink' : 'bg-brand-soft text-foreground'
          )}
        >
          <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
        </div>
        <p className={cn('noema-label mt-4', dark && 'text-muted-foreground')}>{kicker}</p>
        <h3 className="mt-1.5 text-lg font-bold tracking-tight text-foreground">{title}</h3>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{copy}</p>
        {children && <div className="mt-auto pt-6">{children}</div>}
      </HoverGlow>
    </StaggerItem>
  )
}

function BentoSection() {
  return (
    <section className="border-y bg-card py-24 sm:py-32">
      <Container>
        <SectionHeading
          label="The workspace"
          title={
            <>
              One workspace.{' '}
              <span className="noema-mark">Seven movements.</span>
            </>
          }
          copy="Everything Noema AI does is a movement — from the moment information arrives to the moment work gets done. They compound: each one makes the others smarter."
        />
        <Stagger className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-12" gap={0.06}>
          <BentoCard
            className="lg:col-span-7"
            icon={MessageSquareText}
            kicker="Ask"
            title="Ask, and it's answered"
            copy="Natural-language questions over everything you're permitted to see — answered with citations, not guesses."
          >
            <BentoVisualAsk />
          </BentoCard>

          <BentoCard
            className="lg:col-span-5"
            icon={Library}
            kicker="Remember"
            title="Remember everything"
            copy="Half-remembered is enough. Approximate dates, partial names, vague descriptions — Noema AI finds it anyway."
            dark
          >
            <BentoVisualMemory />
          </BentoCard>

          <BentoCard
            className="lg:col-span-3"
            icon={Upload}
            kicker="Capture"
            title="Capture anything"
            copy="Notes, documents, web pages and files — saved in seconds, no filing required."
          >
            <BentoVisualCapture />
          </BentoCard>

          <BentoCard
            className="lg:col-span-3"
            icon={Network}
            kicker="Connect"
            title="See the connections"
            copy="Entities and relations are extracted automatically — your information becomes a graph you can walk."
          >
            <BentoVisualGraph />
          </BentoCard>

          <BentoCard
            className="lg:col-span-3"
            icon={Bot}
            kicker="Act"
            title="Act with oversight"
            copy="Delegate bounded workflows to agents — plans you can read, approvals you control."
          >
            <BentoVisualAgent />
          </BentoCard>

          <BentoCard
            className="lg:col-span-3"
            icon={Sparkles}
            kicker="Skills"
            title="Tuned to how you think"
            copy="Reusable instruction presets — picked with a single “/” — that shape how Noema AI reads, reasons and writes."
          >
            <BentoVisualSkills />
          </BentoCard>

          {/* Tasks — the execution layer. A wide closing row: text left, board right. */}
          <StaggerItem className="sm:col-span-2 lg:col-span-12">
            <HoverGlow className="bento-card noema-sheen flex h-full flex-col p-6 sm:p-7">
              <div className="grid items-center gap-6 lg:grid-cols-2 lg:gap-10">
                <div>
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-soft text-foreground noema-shadow-soft">
                    <ListChecks className="h-[18px] w-[18px]" aria-hidden="true" />
                  </div>
                  <p className="noema-label mt-4">Execute</p>
                  <h3 className="mt-1.5 text-lg font-bold tracking-tight text-foreground">
                    Tasks &amp; Action Items
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    Noema AI turns your knowledge into executable action items —
                    create, assign, prioritize, and finish work in List, Board,
                    and Calendar views. Every task links back to the knowledge it
                    came from.
                  </p>
                </div>
                <BentoVisualTasks />
              </div>
            </HoverGlow>
          </StaggerItem>
        </Stagger>
      </Container>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* 5 — How-it-works strip (the loop in three steps)                    */
/* ------------------------------------------------------------------ */

const LOOP_STEPS = [
  {
    num: '01',
    icon: Upload,
    title: 'Capture',
    copy: 'A quick note, a web page, a PDF — saved in seconds and processed in the background. Summaries, topics and entities appear on their own.',
  },
  {
    num: '02',
    icon: MessageSquareText,
    title: 'Ask & verify',
    copy: 'Natural-language questions over your workspace, answered only from what you’re permitted to see — with citations that open the source.',
  },
  {
    num: '03',
    icon: Workflow,
    title: 'Act',
    copy: 'Turn answers into action — extract tasks from any source, assign and prioritize them, or hand bounded work to agents with approvals you control.',
  },
] as const

function HowItWorksStrip() {
  return (
    <section className="py-24 sm:py-32">
      <Container>
        <SectionHeading
          center
          label="The loop"
          title={
            <>
              From raw information to{' '}
              <span className="noema-mark">finished work</span>
            </>
          }
          copy="The same loop whether you're preparing a brief, closing a decision, or running a weekly report."
        />

        <div className="relative mt-14">
          {/* Connecting hairline through the step nodes (desktop) */}
          <div
            className="absolute top-7 right-[16%] left-[16%] hidden h-px bg-border lg:block"
            aria-hidden="true"
          />
          <span
            className="absolute top-7 left-1/3 hidden h-5 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border bg-card text-brand-deep noema-shadow-soft lg:flex"
            aria-hidden="true"
          >
            <ArrowRight className="h-2.5 w-2.5" />
          </span>
          <span
            className="absolute top-7 left-2/3 hidden h-5 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border bg-card text-brand-deep noema-shadow-soft lg:flex"
            aria-hidden="true"
          >
            <ArrowRight className="h-2.5 w-2.5" />
          </span>

          <Stagger className="grid gap-10 sm:grid-cols-3 lg:gap-8" gap={0.1}>
            {LOOP_STEPS.map((step) => (
              <StaggerItem key={step.num} className="relative flex flex-col items-center text-center">
                <span className="relative z-[1] flex h-14 w-14 items-center justify-center rounded-2xl border bg-card noema-shadow-soft">
                  <step.icon className="h-5 w-5 text-foreground" aria-hidden="true" />
                  <span className="noema-count absolute -top-2 -right-2 flex h-5 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold text-ink">
                    {step.num}
                  </span>
                </span>
                <h3 className="mt-5 text-lg font-bold tracking-tight text-foreground">
                  {step.title}
                </h3>
                <p className="mt-2 max-w-xs text-sm leading-relaxed text-muted-foreground">
                  {step.copy}
                </p>
              </StaggerItem>
            ))}
          </Stagger>
        </div>

        <Reveal className="mt-12 text-center" delay={0.15}>
          <a
            href="#/how-it-works"
            className="noema-link inline-flex items-center gap-1.5 text-sm font-semibold text-foreground"
          >
            See the full loop, stage by stage
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </a>
        </Reveal>
      </Container>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* 6 — Dark section: the living graph + agents narrative               */
/* ------------------------------------------------------------------ */

const TRUST_POINTS = [
  {
    icon: ShieldCheck,
    title: 'Workspaces are isolated',
    copy: 'Every query is scoped to your workspace membership. Private stays private.',
  },
  {
    icon: Quote,
    title: 'Answers cite their sources',
    copy: 'Grounded responses link to the exact knowledge behind every claim.',
  },
  {
    icon: ListChecks,
    title: 'Agents ask before they act',
    copy: 'Consequential actions pause for your explicit approval — never run silently.',
  },
  {
    icon: Download,
    title: 'Your data stays yours',
    copy: 'Export everything as JSON, or delete your account and its workspaces, anytime.',
  },
] as const

function GraphVisual() {
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-3">
        <p className="noema-label">Knowledge graph</p>
        <span className="noema-chip" data-tone="brand">
          <span className="noema-count">214</span> nodes
          <span className="text-muted-foreground">·</span>
          <span className="noema-count">1,208</span> edges
        </span>
      </div>
      <div className="relative mt-5 flex-1">
        <svg viewBox="0 0 480 320" className="w-full" aria-hidden="true">
          {/* Base edges */}
          <path d="M240 160 L100 80" stroke="var(--border)" strokeWidth="1.5" />
          <path d="M240 160 L380 84" stroke="var(--border)" strokeWidth="1.5" />
          <path d="M240 160 L76 224" stroke="var(--border)" strokeWidth="1.5" />
          <path d="M240 160 L392 238" stroke="var(--border)" strokeWidth="1.5" />
          <path d="M240 160 L172 286" stroke="var(--border)" strokeWidth="1.5" />
          <path d="M100 80 L76 224" stroke="var(--border)" strokeWidth="1.5" />
          <path d="M380 84 L392 238" stroke="var(--border)" strokeWidth="1.5" />
          {/* Gold flowing edges */}
          <path d="M240 160 L100 80" stroke="var(--brand)" strokeWidth="1.5" className="noema-flow" />
          <path d="M240 160 L392 238" stroke="var(--brand)" strokeWidth="1.5" className="noema-flow" />
          {/* Center node — the topic */}
          <circle cx="240" cy="160" r="26" fill="var(--brand)" opacity="0.12" />
          <circle cx="240" cy="160" r="11" fill="var(--brand)" stroke="var(--card)" strokeWidth="3" />
          {/* Satellites */}
          <circle cx="100" cy="80" r="7.5" fill="var(--card)" stroke="var(--input)" strokeWidth="1.5" />
          <circle cx="380" cy="84" r="7.5" fill="var(--card)" stroke="var(--input)" strokeWidth="1.5" />
          <circle cx="76" cy="224" r="7.5" fill="var(--card)" stroke="var(--input)" strokeWidth="1.5" />
          <circle cx="392" cy="238" r="7.5" fill="var(--brand)" opacity="0.85" />
          <circle cx="172" cy="286" r="7.5" fill="var(--card)" stroke="var(--input)" strokeWidth="1.5" />
          <circle cx="320" cy="44" r="5.5" fill="var(--muted-foreground)" opacity="0.5" />
          <circle cx="60" cy="140" r="5.5" fill="var(--muted-foreground)" opacity="0.5" />
        </svg>
        {/* Node labels */}
        <span className="noema-chip absolute top-[46%] left-1/2 -translate-x-1/2 -translate-y-[3.4rem]" data-tone="brand">
          Onboarding v2
        </span>
        <span className="noema-chip absolute top-[19%] left-[21%] -translate-x-1/2">
          Team sync — Mar 12
        </span>
        <span className="noema-chip absolute top-[21%] left-[79%] -translate-x-1/2">
          Maya
        </span>
        <span className="noema-chip absolute top-[72%] left-[17%] -translate-x-1/2">
          Pricing decision
        </span>
      </div>
      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border pt-4">
        <span className="noema-chip"><FileText className="h-3 w-3" aria-hidden="true" /> Documents</span>
        <span className="noema-chip"><ListChecks className="h-3 w-3" aria-hidden="true" /> Decisions</span>
        <span className="noema-chip"><User className="h-3 w-3" aria-hidden="true" /> People</span>
        <span className="ml-auto text-[11px] text-muted-foreground">Extracted automatically</span>
      </div>
    </div>
  )
}

function AgentPlanVisual() {
  return (
    <div className="noema-card-dark bento-card-dark space-y-2.5 p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-semibold text-foreground">Weekly market brief — run 12</p>
        <span className="noema-chip" data-tone="warning">Approval</span>
      </div>
      {[
        { label: 'Collect new sources', done: true },
        { label: 'Draft summary with citations', done: true },
        { label: 'Send brief to the team', done: false },
      ].map((s) => (
        <div
          key={s.label}
          className="flex items-center gap-2.5 rounded-lg border bg-muted/50 px-3 py-2 text-xs"
        >
          <span
            className={cn(
              'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
              s.done ? 'border-transparent bg-success text-white' : 'border-border bg-card'
            )}
            aria-hidden="true"
          >
            {s.done && <Check className="h-2.5 w-2.5" />}
          </span>
          <span
            className={cn(
              'truncate',
              s.done ? 'text-muted-foreground' : 'font-medium text-foreground'
            )}
          >
            {s.label}
          </span>
        </div>
      ))}
      <p className="pt-1 text-[11px] leading-relaxed text-muted-foreground">
        Consequential actions pause for explicit approval. Every step is audit-logged.
      </p>
    </div>
  )
}

function DarkSection() {
  return (
    <section className="noema-dark noema-grain relative overflow-hidden border-y bg-background text-foreground">
      <div
        aria-hidden="true"
        className="noema-dots absolute inset-0 opacity-50 [mask-image:radial-gradient(70rem_30rem_at_50%_0%,black,transparent)]"
      />
      <div
        aria-hidden="true"
        className="absolute -top-40 left-1/2 h-96 w-[52rem] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,var(--brand),transparent)] opacity-[0.07]"
      />
      <Container className="relative z-[2] py-24 sm:py-32">
        <SectionHeading
          dark
          label="The connected layer"
          title={
            <>
              Information becomes a{' '}
              <span className="noema-mark">living graph</span>
            </>
          }
          copy="Entities and relations are extracted automatically — your workspace becomes a graph you can walk, question, and put to work."
        />

        <div className="mt-14 grid gap-6 lg:grid-cols-2 lg:gap-10">
          <Reveal>
            <div className="noema-card-dark bento-card-dark h-full p-6 sm:p-8">
              <GraphVisual />
            </div>
          </Reveal>
          <Reveal delay={0.1} className="flex">
            <div className="flex w-full flex-col">
              <p className="noema-label">Agents</p>
              <h3 className="noema-display-sm mt-2 text-2xl text-foreground sm:text-[1.75rem]">
                Delegate the work, keep the oversight
              </h3>
              <p className="mt-4 text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
                Hand bounded tasks to agents: a weekly brief, a source sweep, a
                summary run. Every task starts from a plan you can read, executes
                with a strict tool allowlist, and pauses for approval when an
                action is consequential.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <span className="noema-chip" data-tone="brand">Plans you can read</span>
                <span className="noema-chip" data-tone="brand">Tool allowlists</span>
                <span className="noema-chip" data-tone="brand">Audit-logged</span>
              </div>
              <div className="mt-auto pt-6">
                <AgentPlanVisual />
              </div>
            </div>
          </Reveal>
        </div>

        {/* Trust — the guarantees the product is built on */}
        <div className="mt-16 grid gap-x-8 gap-y-10 border-t border-border pt-12 sm:grid-cols-2 lg:grid-cols-4">
          {TRUST_POINTS.map((point, i) => (
            <Reveal key={point.title} delay={i * 0.07}>
              <div className="flex gap-4">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-border bg-card">
                  <point.icon className="h-5 w-5 text-brand" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-semibold tracking-tight text-foreground">{point.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    {point.copy}
                  </p>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
        <Reveal className="mt-12" delay={0.1}>
          <a
            href="#/security"
            className="noema-link inline-flex items-center gap-1.5 text-sm font-semibold text-brand transition-colors hover:text-foreground"
          >
            Read the full security & privacy disclosure
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </a>
        </Reveal>
      </Container>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* 7 — Stat band (honest numbers)                                      */
/* ------------------------------------------------------------------ */

const STATS = [
  {
    value: 12,
    suffix: '+',
    label: 'Capture formats',
    hint: 'PDFs, decks, spreadsheets, pages, notes — understood on arrival.',
  },
  {
    value: 100,
    suffix: '%',
    label: 'Grounded answers',
    hint: 'Every claim carries a numbered citation to its source.',
  },
  {
    value: 6,
    suffix: '',
    label: 'Stages, one loop',
    hint: 'From ingestion to approval — audited end to end.',
  },
  {
    value: 0,
    suffix: '',
    label: 'Model training',
    hint: 'Your content is never used to train models.',
  },
] as const

function StatBand() {
  return (
    <section className="py-24 sm:py-32">
      <Container>
        <SectionHeading
          center
          label="Proof, not promises"
          title={
            <>
              The numbers we can{' '}
              <span className="noema-mark">stand behind</span>
            </>
          }
          copy="No vanity metrics. These describe exactly what the product does — and what it deliberately doesn't."
        />
        <Stagger className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" gap={0.06}>
          {STATS.map((stat) => (
            <StaggerItem key={stat.label}>
              <div className="noema-topline noema-lift h-full rounded-2xl border bg-card p-6 text-center noema-shadow-soft">
                <p className="text-5xl font-semibold tracking-[-0.03em] text-foreground">
                  <AnimatedNumber
                    value={stat.value}
                    format={(n) => `${Math.round(n)}${stat.suffix}`}
                  />
                </p>
                <p className="mt-3 text-sm font-semibold text-foreground">{stat.label}</p>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                  {stat.hint}
                </p>
              </div>
            </StaggerItem>
          ))}
        </Stagger>
      </Container>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* 8 — Use-cases strip                                                 */
/* ------------------------------------------------------------------ */

const INDIVIDUAL_ROLES = [
  ['Founders', 'Market research, meeting decisions and launch context in one place.'],
  ['Researchers', 'Sources, notes and synthesis — queryable, with citations.'],
  ['Consultants', 'Per-engagement context that survives the project.'],
  ['Writers', 'Reference material and idea trails you can actually find again.'],
] as const

const TEAM_ROLES = [
  ['Startups', 'Institutional memory from day one — not year three.'],
  ['Product teams', 'Specs, feedback and decisions that stay connected.'],
  ['Agencies', 'Each client’s knowledge base, without the silos.'],
] as const

function UseCasesStrip() {
  return (
    <section className="border-y bg-card py-24 sm:py-32">
      <Container>
        <SectionHeading
          label="Who it’s for"
          title="Built for people who work with information"
          copy="The same loop, tuned to very different weeks."
        />
        <div className="mt-12 grid gap-4 lg:grid-cols-2">
          <Reveal>
            <HoverGlow className="bento-card noema-sheen h-full p-7 sm:p-8">
              <p className="noema-label">Individuals</p>
              <ul className="mt-5 space-y-4">
                {INDIVIDUAL_ROLES.map(([role, detail]) => (
                  <li key={role} className="flex flex-col gap-1">
                    <span className="text-sm font-semibold text-foreground">{role}</span>
                    <span className="text-sm leading-relaxed text-muted-foreground">
                      {detail}
                    </span>
                  </li>
                ))}
              </ul>
            </HoverGlow>
          </Reveal>
          <Reveal delay={0.1}>
            <HoverGlow className="bento-card noema-sheen h-full p-7 sm:p-8">
              <p className="noema-label">Teams</p>
              <ul className="mt-5 space-y-4">
                {TEAM_ROLES.map(([role, detail]) => (
                  <li key={role} className="flex flex-col gap-1">
                    <span className="text-sm font-semibold text-foreground">{role}</span>
                    <span className="text-sm leading-relaxed text-muted-foreground">
                      {detail}
                    </span>
                  </li>
                ))}
              </ul>
            </HoverGlow>
          </Reveal>
        </div>
        <Reveal className="mt-8" delay={0.15}>
          <a
            href="#/use-cases"
            className="noema-link inline-flex items-center gap-1.5 text-sm font-semibold text-foreground"
          >
            See the workflows in detail
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </a>
        </Reveal>
      </Container>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* 9 — Pricing preview                                                 */
/* ------------------------------------------------------------------ */

const PREVIEW_PLANS = [
  {
    name: 'Free',
    tagline: 'For getting started',
    features: ['Personal workspace', 'Knowledge capture', 'Grounded Q&A'],
    current: true,
  },
  {
    name: 'Pro',
    tagline: 'For serious individual work',
    features: ['Higher limits', 'Agent workflows', 'Priority processing'],
    current: false,
  },
  {
    name: 'Team',
    tagline: 'For shared knowledge',
    features: ['Shared workspace', 'Roles & permissions', 'Collaboration'],
    current: false,
  },
] as const

function PricingPreview() {
  return (
    <section className="py-24 sm:py-32">
      <Container>
        <SectionHeading
          label="Pricing"
          title={
            <>
              Start free. <span className="noema-mark">Grow when it’s ready.</span>
            </>
          }
        />
        <div className="mt-12 grid gap-4 md:grid-cols-3">
          {PREVIEW_PLANS.map((plan, i) => (
            <Reveal key={plan.name} delay={i * 0.08} className="h-full">
              <div
                className={cn(
                  'noema-sheen h-full rounded-2xl',
                  plan.current && 'lg:scale-[1.02]'
                )}
              >
                <div
                  className={cn(
                    'noema-lift flex h-full flex-col rounded-2xl border bg-card p-6',
                    plan.current
                      ? 'noema-topline border-brand-deep/45 shadow-[0_18px_44px_-14px_color-mix(in_srgb,var(--brand)_32%,transparent),0_10px_30px_-12px_rgba(30,24,4,0.14)]'
                      : 'noema-shadow-soft'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-bold tracking-tight text-foreground">{plan.name}</h3>
                    {plan.current ? (
                      <span className="inline-flex items-center rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-bold text-primary-foreground">
                        Current plan
                      </span>
                    ) : (
                      <span className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                        Coming soon
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-sm text-muted-foreground">{plan.tagline}</p>
                  <ul className="mt-5 space-y-2.5 border-t pt-5">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-2.5 text-sm">
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-soft">
                          <Check className="h-3 w-3 text-foreground" aria-hidden="true" />
                        </span>
                        <span className="text-muted-foreground">{feature}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-6 pt-1">
                    {plan.current ? (
                      <a
                        href="#/sign-up"
                        className="btn-3d-ink noema-press noema-ripple h-10 w-full text-sm"
                      >
                        Start free
                      </a>
                    ) : (
                      <a
                        href="#/pricing"
                        className="btn-3d-outline noema-press h-10 w-full text-sm"
                      >
                        See the plan
                      </a>
                    )}
                  </div>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
        <p className="mt-6 text-sm text-muted-foreground">
          Currently in early access — all workspaces run on the Free plan.
        </p>
      </Container>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* 10 — FAQ                                                            */
/* ------------------------------------------------------------------ */

const FAQ_ITEMS = [
  {
    question: 'How is this different from a notes app?',
    answer:
      'A notes app stores what you write and stops there. Noema AI processes what you save into a knowledge layer — summaries, topics and entities — then lets you ask questions across it, records decisions with their reasoning, and delegates follow-up work to agents with oversight. Storage is the starting point, not the product.',
  },
  {
    question: 'Does Noema AI train on my data?',
    answer:
      'No. Noema AI does not use your content to train models. To generate summaries and answers, your content is sent to the configured AI provider — see the Security page for the full disclosure.',
  },
  {
    question: 'What happens when I delete something?',
    answer:
      'Deleted items move to trash, where they stay until you permanently delete them. Deleting your account removes the workspaces you own, and you can export your data as JSON at any time before you go.',
  },
  {
    question: 'Can I control what agents do?',
    answer:
      'Yes. Agent tasks are bounded workflows: they start from a plan you can read, run with a strict allowlist of tools, and pause for explicit approval before any consequential action. Every action is audit-logged.',
  },
  {
    question: 'Can I use Noema AI with a team?',
    answer:
      'Personal workspaces are private to you. Shared team workspaces with owner, admin and member roles are part of the planned Team plan — Noema AI is currently in early access, and all workspaces run on the Free plan.',
  },
] as const

function FaqSection() {
  return (
    <section className="border-y bg-card py-24 sm:py-32">
      <Container>
        <div className="grid gap-10 lg:grid-cols-5 lg:gap-16">
          <div className="lg:col-span-2">
            <SectionHeading
              label="FAQ"
              title="Questions, answered honestly"
              copy="The things people ask before trusting a workspace with their knowledge. If yours isn't here, contact us."
            />
            <Reveal className="mt-6" delay={0.1}>
              <a
                href="#/contact"
                className="noema-link inline-flex items-center gap-1.5 text-sm font-semibold text-foreground"
              >
                Contact us
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
            </Reveal>
          </div>
          <Reveal className="lg:col-span-3" delay={0.1}>
            <div className="rounded-2xl border bg-card px-6 noema-shadow-soft">
              <Accordion type="single" collapsible className="w-full">
                {FAQ_ITEMS.map((item, index) => (
                  <AccordionItem key={item.question} value={`faq-${index}`}>
                    <AccordionTrigger className="text-left text-base font-semibold">
                      {item.question}
                    </AccordionTrigger>
                    <AccordionContent className="text-sm leading-relaxed text-muted-foreground">
                      {item.answer}
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </div>
          </Reveal>
        </div>
      </Container>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* 11 — Final CTA (dark ink panel with a gold mark glow)               */
/* ------------------------------------------------------------------ */

function FinalCta() {
  return (
    <section className="px-4 pt-24 pb-10 sm:px-6 sm:pt-32 lg:px-10">
      <div className="noema-dark noema-grain relative mx-auto max-w-7xl overflow-hidden rounded-[2rem] bg-background text-foreground noema-shadow-pop">
        <div
          aria-hidden="true"
          className="noema-dots absolute inset-0 opacity-40 [mask-image:radial-gradient(50rem_26rem_at_50%_100%,black,transparent)]"
        />
        <div
          aria-hidden="true"
          className="absolute -bottom-48 left-1/2 h-[26rem] w-[46rem] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,var(--brand),transparent)] opacity-[0.09]"
        />
        {/* Rotating spark mark */}
        <Spark className="noema-spin-slow absolute top-10 right-10 hidden h-24 w-24 text-brand/50 lg:block" />
        <Container className="relative z-[2] py-20 text-center sm:py-28">
          <Reveal>
            <span className="noema-glow inline-flex">
              <NoemaMascot size={46} />
            </span>
          </Reveal>
          <Reveal delay={0.08}>
            <h2 className="noema-display mx-auto mt-7 max-w-2xl text-3xl text-foreground sm:text-5xl">
              Intelligence for everything{' '}
              <span className="noema-mark">you know.</span>
            </h2>
          </Reveal>
          <Reveal delay={0.14}>
            <p className="mx-auto mt-5 max-w-lg text-base leading-relaxed text-muted-foreground">
              Create a free workspace and give your knowledge somewhere to
              compound. You remember — Noema AI finds.
            </p>
          </Reveal>
          <Reveal delay={0.2}>
            <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <a href="#/sign-up" className="btn-3d noema-press noema-ripple h-12 px-8 text-[15px]">
                Start free
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <a href="#/how-it-works" className="btn-3d-cream noema-press noema-ripple h-12 px-8 text-[15px]">
                See how it works
              </a>
            </div>
          </Reveal>
        </Container>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function HomePage() {
  const heroRef = useRef<HTMLElement | null>(null)
  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  })
  const mockY = useTransform(scrollYProgress, [0, 1], [0, 90])
  const mockRotate = useTransform(scrollYProgress, [0, 1], [0.4, -0.8])

  return (
    <>
      {/* 1 — Hero */}
      <section ref={heroRef} className="noema-grain relative overflow-hidden">
        <Parallax strength={26} className="pointer-events-none absolute -inset-24">
          <div aria-hidden="true" className="noema-mesh h-full w-full" />
        </Parallax>
        <div aria-hidden="true" className="noema-grid noema-grid-fade absolute inset-0" />
        <Parallax strength={38} className="pointer-events-none absolute inset-0 z-[1]">
          <HeroSparks />
        </Parallax>
        {/* A slow band of light sweeping across the porcelain */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1] overflow-hidden"
        >
          <div className="noema-aurora absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-brand/[0.05] to-transparent" />
        </div>
        <Container className="relative z-[2] pt-16 pb-20 sm:pt-24 sm:pb-28">
          <div className="mx-auto max-w-3xl text-center">
            <FadeIn delay={0.05}>
              <p className="noema-rise inline-flex items-center gap-2 rounded-full border bg-card px-3.5 py-1.5 text-xs font-medium text-foreground noema-shadow-soft">
                <span className="noema-dot" data-pulse="true" aria-hidden="true" />
                A new way to work with knowledge
                <ArrowRight className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
              </p>
            </FadeIn>

            <h1 className="noema-display mt-7 text-4xl text-foreground sm:text-5xl lg:text-6xl xl:text-7xl">
              <WordReveal text="Your knowledge," delay={0.18} />{' '}
              <WordReveal
                text="understood."
                delay={0.44}
                wordClassName="noema-mark noema-mark-animate"
              />
            </h1>

            <Stagger className="mt-6" gap={0.08} delay={0.68}>
              <StaggerItem>
                <p className="text-sm text-muted-foreground sm:text-[15px]">
                  <span className="font-semibold text-foreground">Watch Noema AI</span>{' '}
                  <Typewriter
                    phrases={[
                      'answer with citations, not guesses.',
                      'remember every decision — and why.',
                      'connect scattered files into one graph.',
                      'delegate work to agents you oversee.',
                    ]}
                    className="font-medium text-brand-text"
                  />
                </p>
              </StaggerItem>

              <StaggerItem>
                <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
                  Noema AI connects the information you collect, the decisions you
                  make, and the work you need to move forward. You remember —
                  Noema AI finds.
                </p>
              </StaggerItem>

              <StaggerItem>
                <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
                  <Magnetic maxShift={8}>
                    <a
                      href="#/sign-up"
                      className="btn-3d noema-press noema-ripple h-12 px-7 text-[15px]"
                    >
                      Start free
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </a>
                  </Magnetic>
                  <a
                    href="#/product"
                    className="btn-3d-outline noema-press noema-ripple h-12 px-7 text-[15px]"
                  >
                    Explore the workspace
                  </a>
                </div>
              </StaggerItem>

              <StaggerItem>
                <div className="mt-9 flex justify-center">
                  <ProductHuntBadge width={210} height={45} />
                </div>
              </StaggerItem>
            </Stagger>
          </div>

          {/* 2 — The workspace, honestly drawn */}
          <div className="relative mx-auto mt-16 w-full max-w-5xl sm:mt-20">
            <motion.div
              initial={{ opacity: 0, y: 56, rotate: 2, scale: 0.965 }}
              animate={{ opacity: 1, y: 0, rotate: 0, scale: 1 }}
              transition={{ duration: 0.9, delay: 1.05, ease: EASE }}
            >
              <motion.div style={{ y: mockY, rotate: mockRotate }}>
                <HeroFloatingChips />
                <Tilt max={4}>
                  <WorkspaceMock />
                </Tilt>
              </motion.div>
            </motion.div>
            <p className="mt-6 text-center text-xs text-muted-foreground">
              The Noema workspace — Ask Noema AI answers with numbered citations
              that open the source.
            </p>
          </div>
        </Container>
      </section>

      {/* 3 — Capture marquee */}
      <CaptureMarquee />

      {/* Problem / solution */}
      <section className="py-24 sm:py-32">
        <Container>
          <SectionHeading
            label="The problem"
            title={
              <>
                Information isn’t the bottleneck.{' '}
                <span className="noema-mark">Connection is.</span>
              </>
            }
            copy="Most tools store more of your work every year — while understanding less of it. Noema AI replaces the scatter with a single layer that knows what you know."
          />
          <div className="mt-12 grid gap-5 lg:grid-cols-2">
            <Reveal delay={0}>
              <div className="h-full rounded-2xl border border-dashed bg-muted/50 p-7 sm:p-9">
                <p className="noema-label">Today</p>
                <h3 className="mt-3 text-xl font-bold tracking-tight text-foreground">
                  Scattered
                </h3>
                <ul className="mt-6 space-y-3.5">
                  {[
                    'Notes in one app, PDFs buried in folders',
                    'Decisions lost in chat threads',
                    'Research repeated from scratch',
                    'Context lives in someone’s head — until they leave',
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-3 text-sm text-muted-foreground">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border">
                        <X className="h-3 w-3" aria-hidden="true" />
                      </span>
                      <span className="leading-relaxed">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </Reveal>
            <Reveal delay={0.1}>
              <div className="noema-topline noema-lift h-full rounded-2xl border border-brand-deep/30 bg-card p-7 noema-shadow-panel sm:p-9">
                <p className="noema-label">With Noema AI</p>
                <h3 className="mt-3 text-xl font-bold tracking-tight text-foreground">Connected</h3>
                <ul className="mt-6 space-y-3.5">
                  {[
                    'One knowledge layer for everything you save',
                    'Answers with citations, not guesses',
                    'Decisions remembered with their reasoning',
                    'Work delegated to agents, under your oversight',
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-3 text-sm text-foreground">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary">
                        <Check className="h-3 w-3 text-primary-foreground" aria-hidden="true" />
                      </span>
                      <span className="leading-relaxed">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </Reveal>
          </div>
        </Container>
      </section>

      {/* 4 — Bento grid */}
      <BentoSection />

      {/* 5 — How-it-works strip */}
      <HowItWorksStrip />

      {/* 6 — Dark contrast section */}
      <DarkSection />

      {/* 7 — Stat band */}
      <StatBand />

      {/* 8 — Use-cases strip */}
      <UseCasesStrip />

      {/* 9 — Pricing preview */}
      <PricingPreview />

      {/* 10 — FAQ */}
      <FaqSection />

      {/* 11 — Final CTA */}
      <FinalCta />
    </>
  )
}
