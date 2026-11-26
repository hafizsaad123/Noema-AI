// Noema marketing contact page — a form that actually submits to /api/contact.
'use client'

import { useState } from 'react'
import { authFetch } from '@/lib/noema/client'
import {
  CircleAlert,
  Handshake,
  LifeBuoy,
  Loader2,
  Send,
  ShieldAlert,
} from 'lucide-react'

import { Reveal } from '@/components/noema/shared/motion'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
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

const FIELD_CLASS = 'noema-field h-11 rounded-xl border-input bg-card shadow-sm'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface FormState {
  name: string
  email: string
  company: string
  message: string
}

const EMPTY_FORM: FormState = { name: '', email: '', company: '', message: '' }

type SubmitStatus = 'idle' | 'submitting' | 'success' | 'error'

/* ------------------------------------------------------------------ */
/* Contact form                                                        */
/* ------------------------------------------------------------------ */

function ContactForm() {
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({})
  const [status, setStatus] = useState<SubmitStatus>('idle')
  const [serverError, setServerError] = useState<string | null>(null)

  function update<K extends keyof FormState>(key: K, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }))
    // Clear the field-level error as the user fixes it.
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev))
  }

  function validate(): boolean {
    const next: Partial<Record<keyof FormState, string>> = {}
    if (!form.name.trim()) next.name = 'Please enter your name.'
    if (!form.email.trim()) next.email = 'Please enter your email address.'
    else if (!EMAIL_PATTERN.test(form.email.trim()))
      next.email = 'Please enter a valid email address.'
    if (form.message.trim().length < 10)
      next.message = 'Message must be at least 10 characters.'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setServerError(null)
    if (!validate()) return

    setStatus('submitting')
    try {
      const res = await authFetch('/api/contact', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: form.name.trim(),
          email: form.email.trim(),
          company: form.company.trim(),
          message: form.message.trim(),
        }),
      })

      if (res.ok) {
        setStatus('success')
        return
      }

      if (res.status === 429) {
        setServerError(
          'You’ve sent several messages recently. Please wait a moment before trying again.'
        )
      } else {
        const data = (await res.json().catch(() => null)) as { error?: string } | null
        setServerError(
          data?.error ??
            'Something went wrong while sending your message. Please try again.'
        )
      }
      setStatus('error')
    } catch {
      setServerError(
        'We couldn’t reach the server. Please check your connection and try again.'
      )
      setStatus('error')
    }
  }

  if (status === 'success') {
    return (
      <div className="noema-pop flex h-full flex-col items-start justify-center noema-panel p-8 sm:p-10">
        <span
          className="flex size-12 items-center justify-center rounded-2xl bg-brand-soft"
          aria-hidden="true"
        >
          <svg viewBox="0 0 24 24" className="size-6" fill="none">
            <path
              d="M5 12.5l4.5 4.5L19 7.5"
              stroke="var(--brand-deep)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="noema-draw"
            />
          </svg>
        </span>
        <h2 className="mt-6 text-2xl font-semibold tracking-tight">Message received</h2>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
          Thanks for writing — we’ll reply to{' '}
          <span className="font-medium text-foreground">{form.email.trim()}</span>.
        </p>
        <button
          type="button"
          onClick={() => {
            setForm(EMPTY_FORM)
            setStatus('idle')
            setServerError(null)
          }}
          className="btn-3d-outline noema-press mt-8 h-11 px-6 text-sm"
        >
          Send another message
        </button>
      </div>
    )
  }

  const submitting = status === 'submitting'

  return (
    <form onSubmit={handleSubmit} noValidate className="noema-panel p-6 sm:p-8">
      {serverError ? (
        <div
          role="alert"
          className="mb-6 flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3"
        >
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
          <p className="text-sm leading-relaxed text-destructive">{serverError}</p>
        </div>
      ) : null}

      <div className="grid gap-6 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="contact-name">
            Name <span className="text-destructive">*</span>
          </Label>
          <Input
            id="contact-name"
            name="name"
            autoComplete="name"
            value={form.name}
            onChange={(e) => update('name', e.target.value)}
            aria-invalid={Boolean(errors.name)}
            placeholder="Maya Chen"
            className={FIELD_CLASS}
          />
          {errors.name ? (
            <p className="text-xs text-destructive">{errors.name}</p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="contact-email">
            Email <span className="text-destructive">*</span>
          </Label>
          <Input
            id="contact-email"
            name="email"
            type="email"
            autoComplete="email"
            value={form.email}
            onChange={(e) => update('email', e.target.value)}
            aria-invalid={Boolean(errors.email)}
            placeholder="maya@company.com"
            className={FIELD_CLASS}
          />
          {errors.email ? (
            <p className="text-xs text-destructive">{errors.email}</p>
          ) : null}
        </div>
      </div>

      <div className="mt-6 space-y-2">
        <Label htmlFor="contact-company">
          Company <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Input
          id="contact-company"
          name="company"
          autoComplete="organization"
          value={form.company}
          onChange={(e) => update('company', e.target.value)}
          placeholder="Where you work, if relevant"
          className={FIELD_CLASS}
        />
      </div>

      <div className="mt-6 space-y-2">
        <Label htmlFor="contact-message">
          Message <span className="text-destructive">*</span>
        </Label>
        <Textarea
          id="contact-message"
          name="message"
          rows={6}
          value={form.message}
          onChange={(e) => update('message', e.target.value)}
          aria-invalid={Boolean(errors.message)}
          placeholder="What’s on your mind?"
          className="noema-field min-h-36 resize-none rounded-xl border-input bg-card shadow-sm"
        />
        {errors.message ? (
          <p className="text-xs text-destructive">{errors.message}</p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Please don’t include passwords or sensitive credentials.
          </p>
        )}
      </div>

      <div className="mt-8 flex items-center justify-between gap-4">
        <p className="text-xs text-muted-foreground">
          Required fields are marked <span className="text-destructive">*</span>
        </p>
        <button
          type="submit"
          disabled={submitting}
          className="btn-3d-ink noema-press noema-ripple h-11 px-6 text-sm disabled:opacity-60"
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Sending…
            </>
          ) : (
            <>
              Send message
              <Send className="h-4 w-4" aria-hidden="true" />
            </>
          )}
        </button>
      </div>
    </form>
  )
}

/* ------------------------------------------------------------------ */
/* Side column                                                         */
/* ------------------------------------------------------------------ */

const CONTACT_CHANNELS = [
  {
    icon: ShieldAlert,
    title: 'Security reports',
    copy: 'Found something that shouldn’t be possible? Tell us directly — see the Security page for the current scope.',
    href: '#/security',
    linkLabel: 'Read the security page',
  },
  {
    icon: Handshake,
    title: 'Partnerships',
    copy: 'Integrations, enterprise requirements, or something we haven’t thought of.',
    href: null,
    linkLabel: null,
  },
  {
    icon: LifeBuoy,
    title: 'Support',
    copy: 'Questions about your workspace, your data, or how a feature behaves.',
    href: null,
    linkLabel: null,
  },
] as const

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function ContactPage() {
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
              Contact
            </p>
            <h1 className="noema-display-sm mt-6 text-4xl text-foreground sm:text-5xl lg:text-6xl">
              Talk to <span className="noema-mark noema-mark-animate">us.</span>
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              Questions, feedback, security reports — it all lands in the same
              place and gets read by a person.
            </p>
          </Reveal>
        </Container>
      </section>

      {/* Form + side column */}
      <section className="py-16 sm:py-24">
        <Container>
          <div className="grid gap-10 lg:grid-cols-3 lg:gap-12">
            <Reveal className="lg:col-span-2">
              <ContactForm />
            </Reveal>

            <Reveal delay={0.08}>
              <p className="noema-label">Ways to reach us</p>
              <ul className="mt-5 space-y-8">
                {CONTACT_CHANNELS.map((channel) => (
                  <li key={channel.title} className="flex gap-4">
                    <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft">
                      <channel.icon className="h-5 w-5 text-foreground" aria-hidden="true" />
                    </div>
                    <div>
                      <h2 className="font-semibold tracking-tight">{channel.title}</h2>
                      <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                        {channel.copy}
                      </p>
                      {channel.href ? (
                        <a
                          href={channel.href}
                          className="noema-link mt-2 inline-block text-sm font-medium text-brand-text"
                        >
                          {channel.linkLabel}
                        </a>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>

              <hr className="noema-hr mt-10" />

              <div className="noema-inset mt-8 p-5">
                <p className="noema-label">Response time</p>
                <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                  We’re a small team. We read every message and usually reply
                  within two business days.
                </p>
              </div>
            </Reveal>
          </div>
        </Container>
      </section>
    </>
  )
}
