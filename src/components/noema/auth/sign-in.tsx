'use client'

import { useState } from 'react'
import { AuthFrame, PasswordInput } from './frame'
import { GoogleButton, AuthDivider } from './google'
import { useRouter } from '@/app/router'
import { useSessionStore } from '@/app/session-store'
import { Loader2 } from 'lucide-react'
import { api, ApiError } from '@/lib/noema/client'
import { setAuthToken } from '@/lib/noema/auth-token'
import { takePendingInvite } from '@/lib/noema/invite'

export function SignInView() {
  const router = useRouter()
  const refresh = useSessionStore((s) => s.refresh)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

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
    if (!email.trim() || !password) {
      setError('Enter your email and password.')
      return
    }
    setSubmitting(true)
    try {
      const data = await api<{ onboarded?: boolean; token?: string }>('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      // Cross-origin deployments authenticate with the Bearer token.
      if (data.token) setAuthToken(data.token)
      await enterWorkspace({ onboarded: Boolean(data.onboarded) })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Sign in failed. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthFrame
      title="Sign in to Noema AI"
      subtitle="Your knowledge, understood. Your work, moved forward."
      footer={
        <>
          New to Noema AI?{' '}
          <a href="#/sign-up" className="noema-link font-medium text-brand-text">
            Create an account
          </a>
        </>
      }
    >
      <div className="space-y-5">
        <GoogleButton />
        <AuthDivider label="or sign in with email" />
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
              autoComplete="current-password"
              placeholder="Your password"
            />
            <p className="text-xs leading-relaxed text-muted-foreground">
              Noema AI has no password reset facility — your password is in the{' '}
              <span className="font-medium text-foreground">noema-account.txt</span> file you saved
              when you signed up (also available in Settings → Profile).
            </p>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="btn-3d-ink noema-press noema-ripple h-11 w-full text-sm disabled:opacity-60 disabled:pointer-events-none"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </div>
    </AuthFrame>
  )
}
