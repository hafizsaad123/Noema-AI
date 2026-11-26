// Noema marketing how-it-works page — v4 "Ink & Gold".
// The capture → understand → retrieve → act loop as a numbered vertical
// timeline: gold node markers, a scroll-animated connecting line, and the
// six pipeline stages stated plainly — including where the system ends.
'use client'

import { useRef } from 'react'
import { motion, useScroll, useSpring } from 'framer-motion'
import { ArrowRight, Search, Sparkles, TriangleAlert, Upload, Workflow } from 'lucide-react'

import {
  Magnetic,
  Parallax,
  Reveal,
  Stagger,
  StaggerItem,
} from '@/components/noema/shared/motion'
import { cn } from '@/lib/utils'

/* ------------------------------------------------------------------ */
/* Local building blocks                                               */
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

/* ------------------------------------------------------------------ */
/* The loop — four phases, six stages                                  */
/* ------------------------------------------------------------------ */

const LOOP_PREVIEW = ['Capture', 'Understand', 'Retrieve', 'Act'] as const

const PHASES = [
  {
    num: '01',
    icon: Upload,
    title: 'Capture',
    line: 'Everything enters through one asynchronous queue — nothing blocks your work while it processes.',
    stages: [
      {
        title: 'Ingestion',
        copy: 'Anything you save — a quick note, a URL, a file upload — enters an asynchronous processing queue. Nothing blocks your work; items process in the background.',
        details: [
          'Each item shows a visible status: pending, processing, ready — or failed.',
          'Failed items can be retried, so a flaky source never disappears.',
          'Notes are stored as written; pages and files are fetched and queued for processing.',
        ],
      },
    ],
  },
  {
    num: '02',
    icon: Sparkles,
    title: 'Understand',
    line: 'Raw content becomes a knowledge layer — summaries, topics and entities you can edit and query.',
    stages: [
      {
        title: 'Understanding',
        copy: 'The system extracts text, splits it into chunks, and uses AI to generate summaries, topics and entities for each item.',
        details: [
          'Generated understanding is editable — you can refine what the system produced.',
          'The original source is always preserved, untouched.',
        ],
      },
    ],
  },
  {
    num: '03',
    icon: Search,
    title: 'Retrieve',
    line: 'Hybrid retrieval finds what you’re permitted to see; answers are generated only from it.',
    stages: [
      {
        title: 'Retrieval',
        copy: 'Queries run hybrid retrieval: keyword matching for precision, semantic reranking for meaning.',
        details: [
          'Permission filters are applied before any AI call — retrieval only ever sees what you’re permitted to see.',
          'Results are ranked by relevance to the question, not recency alone.',
        ],
      },
      {
        title: 'Grounded answers',
        copy: 'Answers are generated only from your permitted workspace content — not from the open internet.',
        details: [
          'Numbered citations link every claim back to its source.',
          'When no workspace sources exist, general knowledge is labeled as such.',
          'When the evidence is thin, Noema AI abstains rather than guessing.',
        ],
      },
    ],
  },
  {
    num: '04',
    icon: Workflow,
    title: 'Act',
    line: 'Bounded workflows do the follow-up work — under plans you can read and approvals you control.',
    stages: [
      {
        title: 'Agents',
        copy: 'Agent tasks are bounded workflows. Each run starts from a plan you can read and executes with step-by-step tracking.',
        details: [
          'Agents operate with a strict allowlist of tools — they cannot act outside it.',
          'Steps, tool calls and outputs are recorded for review.',
        ],
      },
      {
        title: 'Approvals',
        copy: 'Consequential actions pause for explicit approval. Nothing high-impact is ever executed silently.',
        details: [
          'You review what the agent intends to do before it does it.',
          'Approved and rejected actions are audit-logged.',
        ],
      },
    ],
  },
] as const

const LIMITATIONS = [
  'AI can make mistakes — verify citations before acting on them.',
  'Extraction quality depends on the quality of the source material.',
  'Agents work within their tools; they cannot do everything a person could.',
  'No system is a substitute for judgment.',
] as const

/* ------------------------------------------------------------------ */
/* Timeline                                                            */
/* ------------------------------------------------------------------ */

function Pipeline() {
  const ref = useRef<HTMLDivElement | null>(null)
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start 0.72', 'end 0.6'],
  })
  const lineScale = useSpring(scrollYProgress, { stiffness: 140, damping: 30 })

  return (
    <section className="py-24 sm:py-32">
      <Container>
        <div ref={ref} className="relative mx-auto max-w-3xl">
          {/* The rail — hairline with a gold line that draws as you scroll */}
          <div
            className="absolute top-5 bottom-5 left-[1.375rem] w-px bg-border"
            aria-hidden="true"
          >
            <motion.div
              className="h-full w-px origin-top bg-brand-deep"
              style={{ scaleY: lineScale }}
            />
          </div>

          <div className="space-y-14">
            {PHASES.map((phase) => (
              <Reveal key={phase.num} className="relative pl-16 sm:pl-20">
                {/* Gold node marker — a soft gold halo anchors each phase */}
                <span
                  className="noema-count noema-glow-sm absolute top-0 left-0 flex h-11 w-11 items-center justify-center rounded-full border border-brand-deep/40 bg-brand text-sm font-bold text-ink noema-shadow-soft"
                  aria-hidden="true"
                >
                  {phase.num}
                </span>

                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft noema-shadow-soft">
                    <phase.icon className="h-4 w-4 text-foreground" aria-hidden="true" />
                  </span>
                  <h2 className="noema-display-sm text-2xl text-foreground sm:text-[1.75rem]">
                    {phase.title}
                  </h2>
                </div>
                <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
                  {phase.line}
                </p>

                <div
                  className={cn(
                    'mt-6 grid gap-4',
                    phase.stages.length > 1 && 'sm:grid-cols-2'
                  )}
                >
                  {phase.stages.map((stage) => (
                    <div key={stage.title} className="noema-sheen h-full rounded-2xl">
                      <div className="noema-topline h-full rounded-2xl border bg-card p-6 noema-shadow-soft">
                        <h3 className="text-base font-bold tracking-tight text-foreground">
                          {stage.title}
                        </h3>
                        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                          {stage.copy}
                        </p>
                        <ul className="mt-4 space-y-2 border-t pt-4">
                          {stage.details.map((detail) => (
                            <li
                              key={detail}
                              className="flex items-start gap-2.5 text-sm leading-relaxed text-muted-foreground"
                            >
                              <span
                                className="mt-[7px] size-1 shrink-0 rounded-full bg-brand-deep"
                                aria-hidden="true"
                              />
                              {detail}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  ))}
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </Container>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function HowItWorksPage() {
  return (
    <>
      {/* Hero */}
      <section className="noema-grain relative overflow-hidden border-b">
        <div aria-hidden="true" className="noema-mesh absolute inset-0" />
        <div aria-hidden="true" className="noema-grid noema-grid-fade absolute inset-0" />
        <Parallax strength={30} className="pointer-events-none absolute inset-0">
          <Spark className="noema-float absolute left-[10%] top-[28%] hidden h-4 w-4 text-brand/60 lg:block" />
          <Spark className="noema-float-slow absolute right-[12%] top-[36%] hidden h-3 w-3 text-brand-deep/40 lg:block" />
        </Parallax>
        <Container className="relative z-[2] py-20 sm:py-28">
          <Reveal className="max-w-3xl">
            <p className="noema-label inline-flex items-center gap-2 rounded-full border bg-card px-3.5 py-1.5 noema-shadow-soft">
              <span className="noema-dot" aria-hidden="true" />
              How it works
            </p>
            <h1 className="noema-display-sm mt-6 text-4xl text-foreground sm:text-5xl lg:text-6xl">
              How Noema AI{' '}
              <span className="noema-mark noema-mark-animate">works</span>
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              Six stages between raw information and finished work — described
              the way it actually runs, including where it can fall short.
            </p>

            {/* The loop at a glance */}
            <div className="mt-8" aria-label="The loop at a glance">
              <Stagger className="flex flex-wrap items-center gap-2" gap={0.06}>
                {LOOP_PREVIEW.map((label, i) => (
                  <StaggerItem key={label} className="flex items-center gap-2">
                    <span className="noema-chip" data-tone="brand">{label}</span>
                    {i < LOOP_PREVIEW.length - 1 && (
                      <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                    )}
                  </StaggerItem>
                ))}
                <StaggerItem className="flex items-center gap-2">
                  <ArrowRight className="h-3.5 w-3.5 text-brand-deep" aria-hidden="true" />
                  <span className="noema-label">repeat</span>
                </StaggerItem>
              </Stagger>
            </div>

            <div className="mt-8">
              <Magnetic maxShift={8}>
                <a href="#/sign-up" className="btn-3d-ink noema-press noema-ripple h-11 px-6 text-sm">
                  Start free
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </a>
              </Magnetic>
            </div>
          </Reveal>
        </Container>
      </section>

      {/* Pipeline timeline */}
      <Pipeline />

      {/* Limitations */}
      <section className="border-y bg-card py-24 sm:py-32">
        <Container>
          <div className="mx-auto max-w-3xl">
            <Reveal>
              <div className="rounded-2xl border border-warning/30 bg-warning/5 p-6 noema-shadow-soft sm:p-8">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-warning/30 bg-card">
                    <TriangleAlert className="h-5 w-5 text-warning" aria-hidden="true" />
                  </span>
                  <h2 className="text-xl font-bold tracking-tight text-foreground">
                    Limitations — what Noema AI is not
                  </h2>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                  An honest system tells you where it ends. These limits are
                  structural, and we’d rather you know them up front.
                </p>
                <ul className="mt-5 space-y-2.5 border-t border-warning/25 pt-5">
                  {LIMITATIONS.map((limitation) => (
                    <li
                      key={limitation}
                      className="flex items-start gap-2.5 text-sm leading-relaxed text-foreground/90"
                    >
                      <span
                        className="mt-[7px] size-1 shrink-0 rounded-full bg-warning"
                        aria-hidden="true"
                      />
                      {limitation}
                    </li>
                  ))}
                </ul>
              </div>
            </Reveal>
          </div>
        </Container>
      </section>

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
                Watch it work on your <span className="noema-mark">own material.</span>
              </h2>
            </Reveal>
            <Reveal delay={0.08}>
              <p className="mx-auto mt-4 max-w-lg text-base leading-relaxed text-muted-foreground">
                The pipeline is the same for everyone — what changes is what you
                feed it.
              </p>
            </Reveal>
            <Reveal delay={0.14}>
              <div className="mt-8 flex justify-center">
                <a href="#/sign-up" className="btn-3d noema-press noema-ripple h-12 px-8 text-[15px]">
                  Start with Noema AI
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </a>
              </div>
            </Reveal>
          </Container>
        </div>
      </section>
    </>
  )
}
