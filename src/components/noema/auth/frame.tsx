// Shared auth view frame — v4 "Ink & Gold" premium split-screen.
// Left: porcelain form column (max-w-md, vertically centred, generous air).
// Right: a dark brand panel carrying the mark, a set of knowledge quotes
// and a floating gold spark. Below lg the panel hides and the compact
// form-column header carries the brand alone.
'use client'

import { useState } from 'react'
import { ArrowLeft, Eye, EyeOff } from 'lucide-react'
import { NoemaLogo, NoemaMascot } from '@/components/noema/shared/logo'
import { FadeIn, Stagger, StaggerItem } from '@/components/noema/shared/motion'
import { useRouter } from '@/app/router'

/* Knowledge quotes & value props for the brand panel — one voice, quietly confident. */
const QUOTES: readonly { text: string; source?: string }[] = [
  {
    text: 'The mind is not a vessel to be filled, but a fire to be kindled.',
    source: 'Plutarch',
  },
  {
    text: 'Every source you save, every insight you keep — connected into one understanding.',
    source: 'Noema AI',
  },
  {
    text: 'You remember. Noema AI finds — agents that read, distill and connect while you think.',
  },
]

export function AuthFrame({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string
  subtitle?: string
  children: React.ReactNode
  footer?: React.ReactNode
}) {
  const router = useRouter()
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <div className="grid min-h-dvh lg:grid-cols-[1fr_1.12fr]">
        {/* Form column — warm porcelain, quiet structure */}
        <div className="relative flex min-h-dvh flex-col">
          <div aria-hidden="true" className="noema-mesh pointer-events-none absolute inset-0" />

          <header className="relative z-10 flex items-center justify-between gap-4 px-5 pt-5 sm:px-8 sm:pt-6">
            <a href="#/" aria-label="Noema AI home" className="flex items-center">
              <NoemaLogo size={22} />
            </a>
            <button
              type="button"
              onClick={() => router.go('/')}
              className="noema-press flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span className="noema-link">Back to site</span>
            </button>
          </header>

          <main className="relative z-10 flex flex-1 items-center justify-center px-5 py-10 sm:px-8 sm:py-14">
            <FadeIn className="w-full max-w-md">
              <h1 className="noema-display-sm text-2xl text-foreground">{title}</h1>
              {subtitle && (
                <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">{subtitle}</p>
              )}
              <div className="mt-8">{children}</div>
              {footer && (
                <div className="mt-7 text-sm leading-relaxed text-muted-foreground">{footer}</div>
              )}
            </FadeIn>
          </main>

          <footer className="relative z-10 mt-auto border-t">
            <div className="mx-auto flex w-full max-w-md flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 pb-[max(0.875rem,env(safe-area-inset-bottom))] pt-3 sm:px-8">
              <p className="noema-label">Intelligence for everything you know</p>
              <nav aria-label="Legal" className="flex items-center gap-4 text-xs text-muted-foreground">
                <a href="#/terms" className="transition-colors hover:text-foreground">
                  Terms
                </a>
                <a href="#/privacy" className="transition-colors hover:text-foreground">
                  Privacy
                </a>
              </nav>
            </div>
          </footer>
        </div>

        {/* Brand panel — ink & gold. Hidden below lg; the header carries the brand on mobile. */}
        <aside
          className="noema-dark noema-grain relative hidden overflow-hidden bg-background text-foreground lg:flex lg:flex-col"
          aria-label="About Noema AI"
        >
          <div
            aria-hidden="true"
            className="noema-dots absolute inset-0 opacity-40 [mask-image:radial-gradient(64rem_36rem_at_55%_10%,black,transparent)]"
          />
          <div aria-hidden="true" className="noema-mesh absolute inset-0 opacity-70" />
          <div
            aria-hidden="true"
            className="absolute -top-44 right-[-10%] h-[36rem] w-[36rem] rounded-full bg-[radial-gradient(closest-side,var(--brand),transparent)] opacity-[0.08]"
          />
          {/* Floating gold spark — the moment understanding lights up */}
          <svg
            className="noema-float absolute right-10 top-10 h-14 w-14 text-brand/40 xl:right-14 xl:top-14"
            viewBox="0 0 12 12"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M6 0c.5 3.2 2.8 5.5 6 6-3.2.5-5.5 2.8-6 6-.5-3.2-2.8-5.5-6-6 3.2-.5 5.5-2.8 6-6Z"
              fill="currentColor"
            />
          </svg>

          <div className="relative z-[2] flex flex-1 flex-col px-10 py-12 xl:px-16">
            <FadeIn>
              <span className="noema-glow inline-flex">
                <NoemaMascot size={60} />
              </span>
            </FadeIn>
            <div className="my-auto">
              <Stagger as="ul" className="space-y-9" gap={0.09} y={16}>
                {QUOTES.map((quote, i) => (
                  <StaggerItem as="li" key={quote.text} className="border-t border-border/60 pt-5">
                    <div className="flex items-baseline gap-4 sm:gap-5">
                      <span className="noema-count text-xs font-semibold text-brand-text" aria-hidden="true">
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <div>
                        <p className="text-[15px] leading-relaxed text-foreground sm:text-base">
                          {quote.text}
                        </p>
                        {quote.source && (
                          <p className="mt-2 text-xs text-muted-foreground">— {quote.source}</p>
                        )}
                      </div>
                    </div>
                  </StaggerItem>
                ))}
              </Stagger>
            </div>
            <FadeIn delay={0.24}>
              <p className="noema-label">Knowledge, connected.</p>
            </FadeIn>
          </div>
        </aside>
      </div>
    </div>
  )
}

export function PasswordInput({
  id,
  value,
  onChange,
  placeholder,
  autoComplete,
  required = true,
  minLength,
}: {
  id: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  autoComplete?: string
  required?: boolean
  minLength?: number
}) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="relative">
      <input
        id={id}
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        required={required}
        minLength={minLength}
        className="noema-field flex h-11 w-full rounded-xl border border-input bg-card px-3.5 py-2 pr-12 text-sm shadow-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:border-brand-deep/45 focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--brand-deep)_45%,transparent)] focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        className="noema-press absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-muted-foreground transition-colors hover:text-foreground"
      >
        {visible ? (
          <EyeOff className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
        ) : (
          <Eye className="h-5 w-5" strokeWidth={1.8} aria-hidden="true" />
        )}
      </button>
    </div>
  )
}
