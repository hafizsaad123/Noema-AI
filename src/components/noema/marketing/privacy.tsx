// Noema privacy policy — finalized for the November 2026 launch.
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

/** Stable DOM id for a numbered policy section (used by the TOC + scroll spy). */
function sectionId(number: string) {
  return `privacy-sec-${number}`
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
  { number: '1', title: 'Overview' },
  { number: '2', title: 'Information we collect' },
  { number: '3', title: 'How we use it' },
  { number: '4', title: 'AI processing disclosure' },
  { number: '5', title: 'Workspaces & sharing' },
  { number: '6', title: 'Data retention & deletion' },
  { number: '7', title: 'Cookies & sessions' },
  { number: '8', title: 'Your rights' },
  { number: '9', title: 'Changes to this policy' },
  { number: '10', title: 'Contact' },
]

export function PrivacyPage() {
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
              Privacy <span className="noema-mark noema-mark-animate">policy</span>
            </h1>
            <p className="mt-5 flex items-center gap-2.5 text-sm text-muted-foreground">
              <span className="noema-label">Last updated</span>
              <span className="noema-count">October 31, 2026</span>
            </p>
          </Reveal>
        </Container>
      </section>

      {/* Policy body — sticky TOC + measure-restrained column */}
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
              <Section number="1" title="Overview">
                <p>
                  This policy explains what information Noema AI collects, how it is
                  used, and the choices you have. It applies to the Noema AI
                  workspace application and this website, operated by Noema AI
                  (“Noema AI”, “we”, “us”).
                </p>
                <Callout>
                  <p>
                    The short version: your workspace content is yours. We process
                    it to provide the service — including sending it to the
                    configured AI provider to generate summaries and answers — and
                    we do not train models on your content.
                  </p>
                </Callout>
              </Section>

              <Section number="2" title="Information we collect">
                <ul>
                  <li>
                    <strong>Account information.</strong> Your name, email
                    address and authentication credentials when you create an
                    account.
                  </li>
                  <li>
                    <strong>Workspace content.</strong> Everything you save to
                    Noema AI: notes, uploaded files, saved web pages, projects,
                    decisions, conversations and agent task output.
                  </li>
                  <li>
                    <strong>Usage records.</strong> Technical information needed
                    to operate the service, such as processing status, feature
                    usage counts against plan limits, and audit logs of agent
                    actions.
                  </li>
                </ul>
              </Section>

              <Section number="3" title="How we use it">
                <p>We use the information above to:</p>
                <ul>
                  <li>Provide, maintain and improve the Noema AI service.</li>
                  <li>
                    Generate AI output — summaries, topics, entities, search
                    results and answers — from your workspace content, as
                    described in Section 4.
                  </li>
                  <li>
                    Ensure security and prevent abuse, including enforcing
                    workspace permissions and rate limits.
                  </li>
                  <li>Respond to your support and contact requests.</li>
                </ul>
                <Callout>
                  <p>
                    We do not sell your information. We do not use your content to
                    train models.
                  </p>
                </Callout>
              </Section>

              <Section number="4" title="AI processing disclosure">
                <Callout>
                  <p>
                    Noema AI is an AI-powered product. To generate summaries, topics,
                    entities, search results and answers, your workspace content is
                    sent to our configured AI provider (currently Z.ai, operating
                    the GLM model family) and processed under that provider’s
                    terms. Processing is performed only for content you have
                    saved, only to respond to your requests, and only within the
                    permissions of your workspace.
                  </p>
                </Callout>
                <p>
                  If the configured provider changes, this section will be
                  updated before the change takes effect.
                </p>
              </Section>

              <Section number="5" title="Workspaces & sharing">
                <p>
                  Content in your personal workspace is visible only to you.
                  Content in a team workspace is visible to that workspace’s
                  members, subject to their roles. Every query and answer is
                  scoped to the workspaces you belong to; permission filters are
                  applied before any AI processing.
                </p>
                <p>
                  Workspace owners control membership. If you leave a team
                  workspace or your account is removed, your personal workspace
                  remains yours.
                </p>
              </Section>

              <Section number="6" title="Data retention & deletion">
                <ul>
                  <li>
                    Deleted items move to trash and remain recoverable until you
                    permanently delete them.
                  </li>
                  <li>
                    You can export your workspace data, including knowledge items
                    and decisions, as JSON at any time.
                  </li>
                  <li>
                    Deleting your account removes the workspaces you own and
                    their content, following the same permanent-deletion path as
                    trash.
                  </li>
                </ul>
              </Section>

              <Section number="7" title="Cookies & sessions">
                <p>
                  Noema AI uses a single essential session cookie to keep you signed
                  in. No advertising, tracking or analytics cookies are set by
                  this deployment.
                </p>
              </Section>

              <Section number="8" title="Your rights">
                <p>Depending on your jurisdiction, you may have the right to:</p>
                <ul>
                  <li>Access the personal data we hold about you.</li>
                  <li>Export your data in a portable format (available in-app as JSON).</li>
                  <li>Delete your account and the workspaces you own.</li>
                  <li>Object to or restrict certain processing.</li>
                </ul>
                <p>
                  To exercise these rights, use the in-app export and deletion
                  tools or contact us at{' '}
                  <a href="mailto:support@noema.app" className="font-medium text-brand-text underline-offset-4 hover:underline">support@noema.app</a>.
                </p>
              </Section>

              <Section number="9" title="Changes to this policy">
                <p>
                  If we change this policy materially, we will notify you through
                  the service before the change takes effect. The “Last updated”
                  date above will always reflect the current version.
                </p>
              </Section>

              <Section number="10" title="Contact">
                <p>
                  Questions about this policy or your data:{' '}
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
