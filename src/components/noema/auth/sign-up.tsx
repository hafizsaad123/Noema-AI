'use client'

import { useState } from 'react'
import { AuthFrame, PasswordInput } from './frame'
import { SaveCredentialsStep } from './save-credentials'
import { GoogleButton, AuthDivider } from './google'
import { useRouter } from '@/app/router'
import { useSessionStore } from '@/app/session-store'
import { AlertTriangle, Check, Loader2 } from 'lucide-react'
import { api, ApiError } from '@/lib/noema/client'
import { setAuthToken } from '@/lib/noema/auth-token'
import { takePendingInvite } from '@/lib/noema/invite'

/* Small benefit bullets shown under the title — check marks in gold-tinted tiles. */
const BENEFITS = [
  'Free personal workspace, forever',
  'Agents that read, distill and connect for you',
  'Upgrade to team workspaces anytime',
] as const

export function SignUpView() {
  const router = useRouter()
  const refresh = useSessionStore((s) => s.refresh)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  // The account is live the moment the form succeeds — the next screen is the
  // save-your-password interstitial (Noema AI has no password reset facility).
  const [stage, setStage] = useState<'form' | 'saved'>('form')

  const enterWorkspace = async (data: { onboarded: boolean }) => {
    await refresh()
    // If the visitor came from a workspace invitation, return to it.
    const pendingInvite = takePendingInvite()
    if (pendingInvite) {
      router.go(`/invite/${pendingInvite}`)
    } else {
      router.go(data.onboarded ? '/app' : '/app/onboarding')
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting) return
    setError(null)
    if (!name.trim()) {
      setError('Enter your name.')
      return
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      setError('Enter a valid email address.')
      return
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.')
      return
    }
    setSubmitting(true)
    try {
      const data = await api<{ onboarded?: boolean; token?: string }>('/api/auth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), email: email.trim(), password }),
      })
      // Cross-origin deployments authenticate with the Bearer token.
      if (data.token) setAuthToken(data.token)
      // The session already exists — hold the credentials screen until the
      // user confirms they saved them.
      setLastOnboarded(Boolean(data.onboarded))
      setStage('saved')
      window.scrollTo({ top: 0 })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Sign up failed. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  const [lastOnboarded, setLastOnboarded] = useState(false)

  return (
    <AuthFrame
      title={stage === 'form' ? 'Create your workspace' : 'One last important step'}
      subtitle={
        stage === 'form'
          ? 'Start with a personal workspace — upgrade to a team anytime.'
          : 'Noema AI has no password reset. Save your login details now.'
      }
      footer={
        stage === 'form' ? (
          <>
            Already have an account?{' '}
            <a href="#/sign-in" className="noema-link font-medium text-brand-text">
              Sign in
            </a>
          </>
        ) : undefined
      }
    >
      {stage === 'saved' ? (
        <SaveCredentialsStep
          email={email.trim().toLowerCase()}
          password={password}
          name={name.trim()}
          onContinue={() => void enterWorkspace({ onboarded: lastOnboarded })}
        />
      ) : (
        <>
          <div
            className="mb-6 flex items-start gap-3 rounded-xl border border-brand-deep/30 bg-brand/5 px-4 py-3"
            role="note"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-brand-deep" aria-hidden="true" />
            <p className="text-xs leading-relaxed text-muted-foreground">
              Noema AI has <strong className="text-foreground">no password reset facility</strong>.
              Remember your password — after signing up you can download it as a .txt file to keep
              on your device.
            </p>
          </div>
          <ul className="mb-7 space-y-2.5" aria-label="What’s included">
            {BENEFITS.map((benefit) => (
              <li key={benefit} className="flex items-center gap-3 text-sm text-muted-foreground">
                <span
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-soft"
                  aria-hidden="true"
                >
                  <Check className="h-4 w-4 text-brand-deep" strokeWidth={2.25} aria-hidden="true" />
                </span>
                {benefit}
              </li>
            ))}
          </ul>
          <div className="space-y-5">
            <GoogleButton label="Start with Google" />
            <AuthDivider label="or create with email" />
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
              <label htmlFor="name" className="text-sm font-medium">
                Name
              </label>
              <input
                id="name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ada Lovelace"
                className="noema-field flex h-11 w-full rounded-xl border border-input bg-card px-3.5 py-2 text-sm shadow-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:border-brand-deep/45 focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--brand-deep)_45%,transparent)] focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="email" className="text-sm font-medium">
                Email
              </label>
              <input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="noema-field flex h-11 w-full rounded-xl border border-input bg-card px-3.5 py-2 text-sm shadow-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:border-brand-deep/45 focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--brand-deep)_45%,transparent)] focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="password" className="text-sm font-medium">
                Password
              </label>
              <PasswordInput
                id="password"
                value={password}
                onChange={setPassword}
                autoComplete="new-password"
                placeholder="At least 8 characters"
                minLength={8}
              />
              <p className="text-xs leading-relaxed text-muted-foreground">
                By creating an account you agree to our{' '}
                <a href="#/terms" className="noema-link font-medium text-foreground">
                  terms
                </a>{' '}
                and{' '}
                <a href="#/privacy" className="noema-link font-medium text-foreground">
                  privacy policy
                </a>
                . No verification emails — your workspace opens instantly.
              </p>
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="btn-3d-ink noema-press noema-ripple h-11 w-full text-sm disabled:opacity-60 disabled:pointer-events-none"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {submitting ? 'Creating your workspace…' : 'Start with Noema AI'}
            </button>
          </form>
          </div>
        </>
      )}
    </AuthFrame>
  )
}
