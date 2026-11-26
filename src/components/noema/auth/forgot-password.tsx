'use client'

// "Forgot password" — request a reset link by email.
//
// The API never reveals whether an account exists for the address, so this
// view always lands on the same "check your inbox" confirmation either way.

import { useState } from 'react'
import { AuthFrame } from './frame'
import { Loader2, MailCheck } from 'lucide-react'
import { api, ApiError } from '@/lib/noema/client'

export function ForgotPasswordView() {
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [sent, setSent] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting) return
    setError(null)
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      setError('Enter a valid email address.')
      return
    }
    setSubmitting(true)
    try {
      await api('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      })
      setSent(true)
      window.scrollTo({ top: 0 })
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Could not send the reset email. Please try again.',
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthFrame
      title={sent ? 'Check your inbox' : 'Reset your password'}
      subtitle={
        sent
          ? 'If an account exists for that email, a reset link is on its way.'
          : 'Enter the email you signed up with and we’ll send you a secure link to choose a new password.'
      }
      footer={
        <>
          Remembered it?{' '}
          <a href="#/sign-in" className="noema-link font-medium text-brand-text">
            Back to sign in
          </a>
        </>
      }
    >
      {sent ? (
        <div className="space-y-5">
          <div
            className="noema-topline noema-shadow-soft rounded-2xl border border-border bg-card p-6"
            role="status"
          >
            <div className="flex items-start gap-3">
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft"
                aria-hidden="true"
              >
                <MailCheck className="h-5 w-5 text-brand-deep" strokeWidth={2} />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">
                  Reset link sent to{' '}
                  <span className="break-all">{email.trim().toLowerCase()}</span>
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  The link is single-use and expires in <strong className="text-foreground">1 hour</strong>.
                  It may take a minute to arrive — remember to check your spam folder.
                </p>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setSent(false)
              setEmail('')
            }}
            className="noema-link text-sm font-medium text-brand-text"
          >
            Used a different email? Send another link →
          </button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-5" noValidate>
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
            >
              {error}
            </div>
          )}
          <div className="space-y-2">
            <label htmlFor="reset-email" className="text-sm font-medium">
              Email
            </label>
            <input
              id="reset-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              className="noema-field flex h-11 w-full rounded-xl border border-input bg-card px-3.5 py-2 text-sm shadow-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:border-brand-deep/45 focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--brand-deep)_45%,transparent)] focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="btn-3d-ink noema-press noema-ripple h-11 w-full text-sm disabled:opacity-60 disabled:pointer-events-none"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {submitting ? 'Sending reset link…' : 'Send reset link'}
          </button>
          <p className="text-xs leading-relaxed text-muted-foreground">
            For your security the link works once and signs out all other sessions when used.
          </p>
        </form>
      )}
    </AuthFrame>
  )
}
