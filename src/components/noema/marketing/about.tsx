// Noema marketing about page — mission, principles, and the name.
'use client'

import {
  HoverGlow,
  Magnetic,
  Reveal,
  Stagger,
  StaggerItem,
} from '@/components/noema/shared/motion'
import { cn } from '@/lib/utils'

function Container({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn('mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-10', className)}>
      {children}
    </div>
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

const PRINCIPLES = [
  {
    title: 'Useful before impressive',
    copy: 'A feature that demos well but doesn’t hold up under real work doesn’t ship.',
  },
  {
    title: 'Grounded, not fabricated',
    copy: 'Answers cite their sources. When evidence is thin, the system says so.',
  },
  {
    title: 'Low-maintenance by design',
    copy: 'No filing taxonomies to maintain. Capture should take seconds, not decisions.',
  },
  {
    title: 'User control is fundamental',
    copy: 'Your knowledge, your workspace, your exports. Control is not a settings page — it’s the default.',
  },
  {
    title: 'Context compounds',
    copy: 'The value of a knowledge layer grows with what’s in it, so nothing you save should be wasted.',
  },
  {
    title: 'Action with accountability',
    copy: 'Agents do work, but consequential actions require approval and leave a trail.',
  },
  {
    title: 'Teams need boundaries',
    copy: 'Shared knowledge only works when private knowledge stays private. Both are first-class.',
  },
  {
    title: 'Progressive complexity',
    copy: 'Start with a note. Graduate to projects, decisions and agents when you need them — not before.',
  },
  {
    title: 'Trust is part of the interface',
    copy: 'Honest limits, visible statuses, cited answers. You should never wonder whether to believe the tool.',
  },
] as const

export function AboutPage() {
  return (
    <>
      {/* Hero */}
      <section className="noema-grain relative overflow-hidden border-b">
        <div aria-hidden="true" className="noema-mesh absolute inset-0" />
        <div aria-hidden="true" className="noema-grid noema-grid-fade absolute inset-0" />
        <Container className="relative z-[2] py-16 sm:py-24">
          <Reveal className="max-w-3xl">
            <p className="noema-label inline-flex items-center gap-2 rounded-full border bg-card px-3.5 py-1.5 noema-shadow-soft">
              <span className="noema-dot" aria-hidden="true" />
              About
            </p>
            <h1 className="noema-display-sm mt-6 text-4xl text-foreground sm:text-5xl lg:text-6xl">
              About <span className="noema-mark noema-mark-animate">Noema AI</span>
            </h1>
          </Reveal>
        </Container>
      </section>

      {/* Mission — large display statement */}
      <section className="py-16 sm:py-24">
        <Container>
          <div className="mx-auto max-w-3xl">
            <Reveal>
              <p className="noema-label flex items-center gap-2.5">
                <span className="h-px w-6 bg-brand-deep/60" aria-hidden="true" />
                Mission
              </p>
              <p className="noema-display mt-6 text-2xl text-foreground sm:text-4xl">
                Noema AI exists to turn scattered information into{' '}
                <span className="noema-mark noema-mark-animate">usable intelligence</span>{' '}
                and useful action.
              </p>
              <p className="mt-6 text-base leading-relaxed text-muted-foreground">
                The tools we use to think store more every year while
                understanding less — so the work of connecting, recalling and
                following through still falls on you.
              </p>
              <div className="mt-6 space-y-5 text-base leading-relaxed text-muted-foreground">
                <p>
                  We’re building the workspace we wanted for ourselves: one that
                  feels like a research partner with perfect recall, an
                  institutional memory that doesn’t fade, and an operational
                  assistant that follows through — without pretending that AI is
                  infallible.
                </p>
                <p>
                  That last part matters. AI systems that guess confidently are
                  worse than useless for serious work. Noema AI is built to show its
                  sources, admit thin evidence, and ask before acting.
                </p>
              </div>
            </Reveal>
          </div>
        </Container>
      </section>

      {/* Principles — bento */}
      <section className="border-t py-16 sm:py-24">
        <Container>
          <Reveal className="max-w-2xl">
            <p className="noema-label flex items-center gap-2.5">
              <span className="h-px w-6 bg-brand-deep/60" aria-hidden="true" />
              Product principles
            </p>
            <h2 className="noema-display-sm mt-4 text-2xl text-foreground sm:text-3xl">
              How we decide what to build
            </h2>
            <p className="mt-4 text-base leading-relaxed text-muted-foreground">
              Nine principles, in no rush to become ten.
            </p>
          </Reveal>
          <Stagger as="ul" className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" gap={0.06}>
            {PRINCIPLES.map((principle, index) => (
              <StaggerItem as="li" key={principle.title} className="h-full">
                <HoverGlow className="noema-sheen h-full p-5">
                  <p className="noema-count text-[11px] font-semibold text-brand-deep">
                    {String(index + 1).padStart(2, '0')}
                  </p>
                  <h3 className="mt-3 font-semibold tracking-tight text-foreground">
                    {principle.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    {principle.copy}
                  </p>
                </HoverGlow>
              </StaggerItem>
            ))}
          </Stagger>
        </Container>
      </section>

      {/* Why the name */}
      <section className="border-t py-16 sm:py-24">
        <Container>
          <div className="mx-auto max-w-3xl">
            <Reveal>
              <div className="noema-sheen rounded-2xl">
                <div className="noema-panel noema-topline p-7 sm:p-10">
                <p className="noema-label flex items-center gap-2.5">
                  <span className="h-px w-6 bg-brand-deep/60" aria-hidden="true" />
                  Why the name
                </p>
                <p className="noema-display mt-6 text-4xl text-foreground sm:text-5xl">
                  <span className="noema-mark">noema</span>
                </p>
                <p className="mt-2 text-sm text-muted-foreground">νόημα</p>
                <p className="mt-5 text-base leading-relaxed text-muted-foreground">
                  From Greek: “that which is thought; the object of thinking.” In
                  phenomenology, a noema is the content of a thought as it is
                  thought — not the words, not the page, but the understanding
                  itself.
                </p>
                <p className="mt-4 text-base leading-relaxed text-muted-foreground">
                  That is what we want a workspace to hold. Not files. Not
                  folders. The things you actually think, connected and ready to
                  work.
                </p>
                </div>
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
                Build your <span className="noema-mark">second memory.</span>
              </h2>
            </Reveal>
            <Reveal delay={0.08}>
              <p className="mx-auto mt-4 max-w-lg text-base leading-relaxed text-muted-foreground">
                Start a workspace and see whether it thinks the way you do.
              </p>
            </Reveal>
            <Reveal delay={0.14}>
              <div className="mt-8 flex justify-center">
                <Magnetic maxShift={8}>
                  <a href="#/sign-up" className="btn-3d noema-press noema-ripple h-12 px-8 text-[15px]">
                    Start with Noema AI
                  </a>
                </Magnetic>
              </div>
            </Reveal>
          </Container>
        </div>
      </section>
    </>
  )
}
