// Noema marketing security page — only claims the product actually implements.
'use client'

import {
  Database,
  History,
  ListChecks,
  Lock,
  Share2,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react'

import {
  HoverGlow,
  Magnetic,
  Reveal,
  Stagger,
  StaggerItem,
} from '@/components/noema/shared/motion'
import { Button } from '@/components/ui/button'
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

const GUARANTEES = [
  {
    icon: Database,
    title: 'Data ownership',
    copy: 'Your content is yours. Export the full workspace as JSON at any time, and deleting your account removes the workspaces you own.',
  },
  {
    icon: ShieldCheck,
    title: 'Workspace isolation',
    copy: 'Every query is scoped to your workspace membership. Items in your personal workspace stay private to you — there is no cross-workspace leakage.',
  },
  {
    icon: Lock,
    title: 'Access control',
    copy: 'Owner, admin and member roles are enforced server-side on every request — not merely hidden in the interface.',
  },
  {
    icon: ListChecks,
    title: 'Agent safety',
    copy: 'Agents operate with tool allowlists, high-impact actions require explicit approval, and agent actions are audit-logged.',
  },
] as const

const DATA_HANDLING = [
  {
    icon: Share2,
    title: 'AI processing',
    copy: 'To generate summaries and answers, your content is sent to the configured AI provider. Noema AI does not train models on your content.',
  },
  {
    icon: History,
    title: 'Data retention',
    copy: 'Deleted items rest in trash until you permanently delete them. Sessions expire after a period of inactivity.',
  },
] as const

export function SecurityPage() {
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
              Security
            </p>
            <h1 className="noema-display-sm mt-6 text-4xl text-foreground sm:text-5xl lg:text-6xl">
              Security &amp; <span className="noema-mark noema-mark-animate">privacy</span>
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              Everything below describes behavior that is implemented in this
              deployment today. Where something doesn’t exist yet, we say so.
            </p>
          </Reveal>
        </Container>
      </section>

      {/* Guarantees — bento with pointer glow */}
      <section className="py-16 sm:py-24">
        <Container>
          <Reveal className="max-w-2xl">
            <p className="noema-label flex items-center gap-2.5">
              <span className="h-px w-6 bg-brand-deep/60" aria-hidden="true" />
              Guarantees
            </p>
            <h2 className="noema-display-sm mt-4 text-2xl text-foreground sm:text-3xl">
              What’s guaranteed today
            </h2>
          </Reveal>
          <Stagger className="mt-12 grid gap-5 sm:grid-cols-2" gap={0.06}>
            {GUARANTEES.map((item) => (
              <StaggerItem key={item.title} className="h-full">
                <HoverGlow className="noema-sheen h-full p-6">
                  <div className="flex size-10 items-center justify-center rounded-xl bg-brand-soft">
                    <item.icon className="h-5 w-5 text-foreground" aria-hidden="true" />
                  </div>
                  <h3 className="mt-5 font-semibold tracking-tight text-foreground">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {item.copy}
                  </p>
                </HoverGlow>
              </StaggerItem>
            ))}
          </Stagger>
        </Container>
      </section>

      {/* Honest limits */}
      <section className="border-t py-16 sm:py-24">
        <Container>
          <div className="mx-auto max-w-3xl">
            <Reveal>
              <p className="noema-label flex items-center gap-2.5">
                <span className="h-px w-6 bg-brand-deep/60" aria-hidden="true" />
                Honest limits
              </p>
              <h2 className="noema-display-sm mt-4 text-2xl text-foreground sm:text-3xl">
                What this deployment has not done
              </h2>
            </Reveal>
            <Reveal delay={0.08} className="mt-8">
              <div className="rounded-2xl border border-warning/30 bg-warning/5 p-6 noema-shadow-soft sm:p-8">
                <div className="flex items-start gap-3.5">
                  <TriangleAlert
                    className="mt-0.5 h-5 w-5 shrink-0 text-warning"
                    aria-hidden="true"
                  />
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    This deployment has not undergone third-party security audits —
                    no SOC 2, no ISO 27001. If you discover an issue or something
                    behaves in a way this page doesn’t describe, please tell us.
                  </p>
                </div>
                <div className="mt-5">
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="border-warning/40 bg-warning/5 text-warning hover:bg-warning/10 hover:text-warning"
                  >
                    <a href="#/contact">Report a concern</a>
                  </Button>
                </div>
              </div>
            </Reveal>
          </div>
        </Container>
      </section>

      {/* Data handling */}
      <section className="border-t py-16 sm:py-24">
        <Container>
          <Reveal className="max-w-2xl">
            <p className="noema-label flex items-center gap-2.5">
              <span className="h-px w-6 bg-brand-deep/60" aria-hidden="true" />
              Data handling
            </p>
            <h2 className="noema-display-sm mt-4 text-2xl text-foreground sm:text-3xl">
              AI processing &amp; retention
            </h2>
          </Reveal>
          <Stagger className="mt-12 grid gap-5 sm:grid-cols-2" gap={0.06}>
            {DATA_HANDLING.map((item) => (
              <StaggerItem key={item.title} className="h-full">
                <div className="noema-inset h-full p-6">
                  <div className="flex size-10 items-center justify-center rounded-xl border bg-card noema-shadow-soft">
                    <item.icon className="h-5 w-5 text-foreground" aria-hidden="true" />
                  </div>
                  <h3 className="mt-5 font-semibold tracking-tight text-foreground">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                    {item.copy}
                  </p>
                </div>
              </StaggerItem>
            ))}
          </Stagger>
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
                Trust is part of the <span className="noema-mark">interface.</span>
              </h2>
            </Reveal>
            <Reveal delay={0.08}>
              <p className="mx-auto mt-4 max-w-lg text-base leading-relaxed text-muted-foreground">
                Start a workspace, point it at something real, and check every
                answer against its sources.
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
