// Noema marketing use-cases page — v4 "Ink & Gold".
// Persona bento (individuals / teams) followed by honest scenario sections:
// problem, workflow and outcome for five very different jobs.
'use client'

import { ArrowRight, User, Users } from 'lucide-react'

import {
  HoverGlow,
  Magnetic,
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
/* Personas                                                            */
/* ------------------------------------------------------------------ */

type Persona = {
  icon: typeof User
  label: string
  copy: string
  roles: ReadonlyArray<readonly [string, string]>
}

const PERSONAS: readonly Persona[] = [
  {
    icon: User,
    label: 'Individuals',
    copy: 'A private second memory for the work only you can see.',
    roles: [
      ['Founders', 'Market research, meeting decisions and launch context in one place.'],
      ['Researchers', 'Sources, notes and synthesis — queryable, with citations.'],
      ['Consultants', 'Per-engagement context that survives the project.'],
      ['Writers', 'Reference material and idea trails you can actually find again.'],
    ],
  },
  {
    icon: Users,
    label: 'Teams',
    copy: 'A shared layer the whole team can query — with clear boundaries.',
    roles: [
      ['Startups', 'Institutional memory from day one — not year three.'],
      ['Product teams', 'Specs, feedback and decisions that stay connected.'],
      ['Agencies', 'Each client’s knowledge base, without the silos.'],
    ],
  },
]

function PersonaSection() {
  return (
    <section className="border-y bg-card py-24 sm:py-32">
      <Container>
        <Reveal className="max-w-2xl">
          <p className="noema-label flex items-center gap-2.5">
            <span className="h-px w-6 bg-brand-deep/60" aria-hidden="true" />
            Personas
          </p>
          <h2 className="noema-display mt-4 text-3xl text-foreground sm:text-4xl lg:text-[2.6rem]">
            Two ways in, <span className="noema-mark">one loop</span>
          </h2>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">
            Start alone with a private workspace, or start shared — the capture,
            understanding and reasoning underneath are identical.
          </p>
        </Reveal>
        <Stagger className="mt-12 grid gap-4 lg:grid-cols-2" gap={0.06}>
          {PERSONAS.map((persona) => (
            <StaggerItem key={persona.label}>
              <HoverGlow className="bento-card noema-sheen flex h-full flex-col p-7 sm:p-8">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-foreground noema-shadow-soft">
                  <persona.icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <h3 className="mt-4 text-lg font-bold tracking-tight text-foreground">
                  {persona.label}
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  {persona.copy}
                </p>
                <ul className="mt-6 space-y-4 border-t pt-6">
                  {persona.roles.map(([role, detail]) => (
                    <li key={role} className="flex flex-col gap-1">
                      <span className="text-sm font-semibold text-foreground">{role}</span>
                      <span className="text-sm leading-relaxed text-muted-foreground">
                        {detail}
                      </span>
                    </li>
                  ))}
                </ul>
              </HoverGlow>
            </StaggerItem>
          ))}
        </Stagger>
      </Container>
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Scenarios                                                           */
/* ------------------------------------------------------------------ */

const USE_CASES = [
  {
    id: 'founders',
    persona: 'Founders & operators',
    title: 'Run the company from one memory',
    problem:
      'The context that matters — market research, meeting decisions, investor conversations, product bets — lives across notes apps, chat threads and documents. When you need the reasoning behind a decision, you reconstruct it from memory.',
    workflow: [
      'Capture market research, competitor pages and meeting decisions as they happen.',
      'Ask grounded questions — “what did we decide about pricing, and why?” — with citations back to the source.',
      'Delegate a weekly brief: the agent gathers new sources, drafts the summary, and waits for your approval before sending.',
    ],
    outcome: 'Decisions and their reasoning are never lost.',
  },
  {
    id: 'research',
    persona: 'Research & strategy',
    title: 'Synthesis in hours, not days',
    problem:
      'Sources pile up faster than you can read them. The hard part isn’t finding material — it’s holding it all in your head long enough to compare, contrast and write.',
    workflow: [
      'Save web pages, PDFs and interview notes into a project as you collect them.',
      'Ask comparative questions with citations — “which sources disagree on churn drivers?”',
      'Run a research task that sweeps new sources, extracts positions, and drafts the comparison for you to verify.',
    ],
    outcome: 'Evidence-backed reports in hours.',
  },
  {
    id: 'product',
    persona: 'Product & design',
    title: 'The “why” behind every choice',
    problem:
      'Specs, feedback and decisions scatter across tickets, docs and threads. Six months later, nobody can say why a feature shipped the way it did — including the people who shipped it.',
    workflow: [
      'Scope projects that keep specs, feedback and decisions connected.',
      'Record decisions with their context — sources, trade-offs, alternatives considered.',
      'Ask the project for an intelligence brief before planning: open questions, past decisions, related feedback.',
    ],
    outcome: 'The “why” behind every choice is retrievable.',
  },
  {
    id: 'agencies',
    persona: 'Agencies & consultancies',
    title: 'Institutional memory that outlives staff',
    problem:
      'Each client engagement is a knowledge silo — in someone’s inbox, someone’s drive, someone’s head. When a team member leaves, their context leaves with them.',
    workflow: [
      'Give every client engagement its own project and knowledge base.',
      'Share a team workspace with roles: owners and admins manage, members contribute.',
      'Ask grounded questions across engagements — “which clients reacted to the retainer change?”',
    ],
    outcome: 'Institutional memory that survives staff changes.',
  },
  {
    id: 'teams',
    persona: 'Teams & organizations',
    title: 'Shared knowledge without leaks',
    problem:
      'Private notes and shared knowledge blur together. People either keep everything personal — so nothing compounds — or share everything — so sensitive material leaks.',
    workflow: [
      'Keep personal workspaces private by default; nobody sees them but you.',
      'Move knowledge into team workspaces with explicit visibility.',
      'Track who did what with per-member attribution on shared activity.',
    ],
    outcome: 'Shared knowledge without leaks.',
  },
] as const

function ScenarioSections() {
  return (
    <>
      {USE_CASES.map((useCase, index) => (
        <section
          key={useCase.id}
          className={cn('py-20 sm:py-28', index % 2 === 1 && 'border-y bg-card')}
        >
          <Container>
            <div className="grid gap-10 lg:grid-cols-2 lg:gap-16">
              <Reveal className={cn('flex flex-col', index % 2 === 1 && 'lg:order-2')}>
                <p className="noema-label flex items-center gap-2.5">
                  <span className="noema-count text-brand-deep">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="h-px w-5 bg-border" aria-hidden="true" />
                  {useCase.persona}
                </p>
                <h2 className="noema-display-sm mt-4 text-2xl text-foreground sm:text-3xl">
                  {useCase.title}
                </h2>
                <div className="mt-6">
                  <p className="noema-label mb-2">The problem</p>
                  <p className="text-base leading-relaxed text-muted-foreground">
                    {useCase.problem}
                  </p>
                </div>
                <div className="mt-auto pt-8">
                  <div className="noema-topline rounded-xl border border-brand-deep/25 bg-brand-soft/40 px-5 py-4">
                    <p className="noema-label mb-1.5">The outcome</p>
                    <p className="text-sm font-semibold leading-relaxed text-foreground">
                      {useCase.outcome}
                    </p>
                  </div>
                </div>
              </Reveal>

              <Reveal delay={0.1} className={cn(index % 2 === 1 && 'lg:order-1')}>
                <div className="noema-panel h-full p-6 noema-shadow-panel sm:p-8">
                  <p className="noema-label">The Noema AI workflow</p>
                  <ol className="mt-6 space-y-6">
                    {useCase.workflow.map((step, stepIndex) => (
                      <li key={step} className="relative flex gap-4">
                        <span className="noema-count flex size-7 shrink-0 items-center justify-center rounded-full border border-brand-deep/30 bg-brand-soft text-xs font-bold text-foreground">
                          {stepIndex + 1}
                        </span>
                        <p className="pt-0.5 text-sm leading-relaxed text-muted-foreground">
                          {step}
                        </p>
                      </li>
                    ))}
                  </ol>
                </div>
              </Reveal>
            </div>
          </Container>
        </section>
      ))}
    </>
  )
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function UseCasesPage() {
  return (
    <>
      {/* Hero */}
      <section className="noema-grain relative overflow-hidden border-b">
        <div aria-hidden="true" className="noema-mesh absolute inset-0" />
        <div aria-hidden="true" className="noema-grid noema-grid-fade absolute inset-0" />
        <Spark className="noema-float absolute left-[9%] top-[26%] hidden h-4 w-4 text-brand/60 lg:block" />
        <Spark className="noema-float-slow absolute right-[11%] top-[34%] hidden h-3 w-3 text-brand-deep/40 lg:block" />
        <Container className="relative z-[2] py-20 sm:py-28">
          <Reveal className="max-w-3xl">
            <p className="noema-label inline-flex items-center gap-2 rounded-full border bg-card px-3.5 py-1.5 noema-shadow-soft">
              <span className="noema-dot" aria-hidden="true" />
              Use cases
            </p>
            <h1 className="noema-display-sm mt-6 text-4xl text-foreground sm:text-5xl lg:text-6xl">
              Built for people who{' '}
              <span className="noema-mark noema-mark-animate">work with information</span>
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              The same loop — capture, understand, remember, reason, act —
              applied to five very different jobs.
            </p>
          </Reveal>
        </Container>
      </section>

      {/* Personas */}
      <PersonaSection />

      {/* Scenarios */}
      <ScenarioSections />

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
                Which one sounds like <span className="noema-mark">your week?</span>
              </h2>
            </Reveal>
            <Reveal delay={0.08}>
              <p className="mx-auto mt-4 max-w-lg text-base leading-relaxed text-muted-foreground">
                Every workflow on this page starts the same way — with a free
                workspace and something you’re working on.
              </p>
            </Reveal>
            <Reveal delay={0.14}>
              <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Magnetic maxShift={8}>
                  <a href="#/sign-up" className="btn-3d noema-press noema-ripple h-12 px-8 text-[15px]">
                    Start with Noema AI
                  </a>
                </Magnetic>
                <a href="#/product" className="btn-3d-cream noema-press noema-ripple h-12 px-8 text-[15px]">
                  Explore the product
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
