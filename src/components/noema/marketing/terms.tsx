// Noema terms of service — finalized for the November 2026 launch.
'use client'

import { useEffect, useState } from 'react'

import { Reveal } from '@/components/noema/shared/motion'
import { cn } from '@/lib/utils'

function Container({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn('mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-10', className)}>
      {children}
    </div>
  )
}

/** Stable DOM id for a numbered terms section (used by the TOC + scroll spy). */
function sectionId(number: string) {
  return `terms-sec-${number}`
}

function Section({
  number,
  title,
  children,
}: {
  number: string
  title: string
  children: React.ReactNode
}) {
  return (
    <section id={sectionId(number)} className="scroll-mt-28 border-t py-10 first:border-t-0 first:pt-0">
      <h2 className="noema-display-sm text-xl text-foreground sm:text-2xl">
        <span className="mr-3 noema-count text-sm font-medium text-brand-deep">{number}</span>
        {title}
      </h2>
      <div className="mt-4 space-y-4 text-sm leading-relaxed text-muted-foreground [&_li]:leading-relaxed [&_ol]:list-decimal [&_ol]:space-y-2 [&_ol]:pl-5 [&_strong]:font-medium [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  )
}

/** Gold left-border callout for the clauses that matter most. */
function Callout({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-r-xl border-l-2 border-brand-deep/70 bg-brand-soft/25 px-5 py-4 text-foreground">
      {children}
    </div>
  )
}

/** Mini table of contents — sticky on lg, scroll-spy active states. */
const TOC: ReadonlyArray<{ number: string; title: string }> = [
  { number: '1', title: 'Acceptance' },
  { number: '2', title: 'Accounts' },
  { number: '3', title: 'Acceptable use' },
  { number: '4', title: 'Your content' },
  { number: '5', title: 'AI limitations' },
  { number: '6', title: 'Workspaces & teams' },
  { number: '7', title: 'Subscriptions & billing' },
  { number: '8', title: 'Termination' },
  { number: '9', title: 'Disclaimers & limitation of liability' },
  { number: '10', title: 'Changes to these terms' },
  { number: '11', title: 'Contact' },
]

export function TermsPage() {
  const [active, setActive] = useState(TOC[0].number)

  useEffect(() => {
    const onScroll = () => {
      const probe = window.innerHeight * 0.35
      let current = TOC[0].number
      for (const item of TOC) {
        const el = document.getElementById(sectionId(item.number))
        if (el && el.getBoundingClientRect().top <= probe) current = item.number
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
        <Container className="relative z-[2] py-16 sm:py-20">
          <Reveal className="mx-auto max-w-3xl">
            <p className="noema-label inline-flex items-center gap-2 rounded-full border bg-card px-3.5 py-1.5 noema-shadow-soft">
              <span className="noema-dot" aria-hidden="true" />
              Legal
            </p>
            <h1 className="noema-display-sm mt-6 text-4xl text-foreground sm:text-5xl lg:text-6xl">
              Terms of <span className="noema-mark noema-mark-animate">service</span>
            </h1>
            <p className="mt-5 flex items-center gap-2.5 text-sm text-muted-foreground">
              <span className="noema-label">Last updated</span>
              <span className="noema-count">October 31, 2026</span>
            </p>
          </Reveal>
        </Container>
      </section>

      {/* Terms body — sticky TOC + measure-restrained column */}
      <section className="py-14 sm:py-20">
        <Container>
          <div className="mx-auto grid w-full max-w-5xl gap-10 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-14">
            <aside className="hidden lg:block">
              <nav aria-label="On this page" className="sticky top-24">
                <p className="noema-label">On this page</p>
                <ul className="mt-4 space-y-1">
                  {TOC.map((item) => (
                    <li key={item.number}>
                      <button
                        type="button"
                        onClick={() => scrollTo(sectionId(item.number))}
                        aria-current={active === item.number ? 'true' : undefined}
                        className={cn(
                          'flex w-full items-baseline gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors',
                          active === item.number
                            ? 'bg-brand-soft/70 font-semibold text-foreground'
                            : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                        )}
                      >
                        <span className="noema-count text-xs text-muted-foreground/70">
                          {item.number}
                        </span>
                        {item.title}
                      </button>
                    </li>
                  ))}
                </ul>
              </nav>
            </aside>

            <article className="noema-panel max-w-3xl px-6 py-8 sm:px-10 sm:py-10">
              <Section number="1" title="Acceptance">
                <p>
                  By creating an account or using Noema AI, you agree to these
                  terms. If you do not agree, do not use the service. These terms
                  apply to the Noema workspace application operated by Noema AI
                  (“Noema AI”, “we”, “us”).
                </p>
              </Section>

              <Section number="2" title="Accounts">
                <p>
                  You must provide accurate account information and keep your
                  credentials secure. You are responsible for activity that
                  occurs under your account. Notify us immediately if you believe
                  your account has been compromised.
                </p>
              </Section>

              <Section number="3" title="Acceptable use">
                <p>You agree not to:</p>
                <ul>
                  <li>Use Noema AI for unlawful purposes or to store unlawful content.</li>
                  <li>
                    Scrape, reverse engineer, or attempt to extract the source
                    code of the service, except as permitted by law.
                  </li>
                  <li>
                    Probe, scan or attempt to access other users’ data, workspaces
                    or accounts.
                  </li>
                  <li>
                    Interfere with the operation of the service, including
                    exceeding reasonable request rates or plan limits.
                  </li>
                </ul>
              </Section>

              <Section number="4" title="Your content">
                <p>
                  You retain ownership of everything you save to Noema AI — notes,
                  files, pages, projects and decisions (“Your Content”).
                </p>
                <Callout>
                  <p>
                    You grant Noema AI a limited, non-exclusive license to process
                    Your Content solely as needed to provide the service to you:
                    storing it, indexing it, and sending it to the configured AI
                    provider to generate summaries and answers. This license ends
                    when you permanently delete the content or your account.
                  </p>
                </Callout>
              </Section>

              <Section number="5" title="AI limitations">
                <p>
                  Noema AI generates output using AI. That output may be incomplete,
                  outdated or incorrect, even when it cites sources. You are
                  responsible for verifying important information before relying
                  on it.
                </p>
                <Callout>
                  <p>
                    Noema AI is not a substitute for professional advice — medical,
                    legal, financial or otherwise.
                  </p>
                </Callout>
              </Section>

              <Section number="6" title="Workspaces & teams">
                <p>
                  Workspace owners and admins are responsible for managing
                  membership and roles in their workspaces, including removing
                  departing members and reviewing what is shared.
                </p>
                <p>
                  Content in a team workspace is visible to its members according
                  to their roles. Members should not save content to a shared
                  workspace if it is not appropriate for that audience.
                </p>
              </Section>

              <Section number="7" title="Subscriptions & billing">
                <p>
                  Billing is not yet enabled in this deployment. All workspaces
                  currently run on the Free plan, with published plan limits
                  enforced where applicable.
                </p>
                <p>
                  When paid plans become available, subscriptions will be
                  governed by the plan terms published at the time of purchase,
                  and these terms will be updated accordingly. No charge will be
                  possible before that happens.
                </p>
              </Section>

              <Section number="8" title="Termination">
                <p>
                  You may delete your account at any time, which removes the
                  workspaces you own. We may suspend or terminate accounts that
                  violate these terms or create risk for other users or the
                  service, with notice where practicable.
                </p>
              </Section>

              <Section number="9" title="Disclaimers & limitation of liability">
                <p>
                  The service is provided “as is” and “as available”, without
                  warranties of any kind, express or implied, including
                  merchantability, fitness for a particular purpose and
                  non-infringement.
                </p>
                <Callout>
                  <p>
                    To the maximum extent permitted by law, Noema AI’s aggregate
                    liability arising from or relating to the service is limited to
                    the greater of (a) the amounts you paid us, if any, in the
                    twelve (12) months preceding the claim, or (b) one hundred
                    U.S. dollars (US $100), and neither party is liable for
                    indirect, incidental or consequential damages.
                  </p>
                </Callout>
              </Section>

              <Section number="10" title="Changes to these terms">
                <p>
                  We may update these terms as the service evolves. For material
                  changes, we will notify you through the service before the
                  change takes effect. Continued use after the effective date
                  constitutes acceptance.
                </p>
              </Section>

              <Section number="11" title="Contact">
                <p>
                  Questions about these terms:{' '}
                  <a href="mailto:support@noema.app" className="font-medium text-brand-text underline-offset-4 hover:underline">support@noema.app</a>, or
                  via the <a href="#/contact" className="font-medium text-brand-text underline-offset-4 hover:underline">contact page</a>.
                </p>
                <p>Noema AI · noema.ai</p>
              </Section>
            </article>
          </div>
        </Container>
      </section>
    </>
  )
}
