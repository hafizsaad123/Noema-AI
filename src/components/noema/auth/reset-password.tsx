'use client'

// "Choose a new password" — the landing view for the single-use link from
// the password reset email (#/reset-password?token=<one-time token>).
//
// On success the API rotates the password, signs out every other session and
// returns a fresh session — so this view lands the user straight in the
// workspace, exactly like a normal sign-in.

import { useState } from 'react'
import { AuthFrame, PasswordInput } from './frame'
import { useRouter } from '@/app/router'
import { useSessionStore } from '@/app/session-store'
import { AlertTriangle, Loader2 } from 'lucide-react'
import { api, ApiError } from '@/lib/noema/client'
import { setAuthToken } from '@/lib/noema/auth-token'
import { takePendingInvite } from '@/lib/noema/invite'

export function ResetPasswordView() {
  const router = useRouter()
  const refresh = useSessionStore((s) => s.refresh)
  const token = router.query.get('token') ?? ''
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  // Set when the link itself is unusable (missing, invalid or expired) — the
  // only way forward is requesting a fresh one.
  const [dead, setDead] = useState<string | null>(!token ? 'This reset link is missing its token.' : null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting) return
    setError(null)
    if (password.length < 8) {
      setError('Password must be at least 8 characters.')
      return
    }
    if (password !== confirm) {
      setError('Passwords do not match.')
      return
    }
    setSubmitting(true)
    try {
      const data = await api<{ onboarded?: boolean; token?: string }>('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token, password }),
      })
      // The API issued a fresh session with the new password — cross-origin
      // frontends carry it as a Bearer token.
      if (data.token) setAuthToken(data.token)
      await refresh()
      const pendingInvite = takePendingInvite()
      router.go(
        pendingInvite
          ? `/invite/${pendingInvite}`
          : data.onboarded
            ? '/app'
            : '/app/onboarding',
      )
    } catch (err) {
      if (err instanceof ApiError && (err.status === 400 || err.status === 404)) {
        // Invalid, already-used or expired link — a new one is required.
        setDead(err.message)
      } else {
        setError(err instanceof ApiError ? err.message : 'Could not reset your password. Please try again.')
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (dead) {
    return (
      <AuthFrame
        title="This reset link won't work"
        subtitle="Password reset links are single-use and expire after 1 hour."
        footer={
          <>
            Know your password?{' '}
            <a href="#/sign-in" className="noema-link font-medium text-brand-text">
              Back to sign in
            </a>
          </>
        }
      >
        <div className="space-y-5">
          <div
            role="alert"
            className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
              <p className="text-sm leading-relaxed text-foreground">{dead}</p>
            </div>
          </div>
          <a
            href="#/forgot-password"
            className="btn-3d-ink noema-press noema-ripple flex h-11 items-center justify-center text-sm"
          >
            Request a new reset link
          </a>
        </div>
      </AuthFrame>
    )
  }

  return (
    <AuthFrame
      title="Choose a new password"
      subtitle="Pick a strong password — you’ll be signed in straight after."
      footer={
        <>
          Remembered your old one?{' '}
          <a href="#/sign-in" className="noema-link font-medium text-brand-text">
            Back to sign in
          </a>
        </>
      }
    >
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
          <label htmlFor="new-password" className="text-sm font-medium">
            New password
          </label>
          <PasswordInput
            id="new-password"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            placeholder="At least 8 characters"
            minLength={8}
          />
        </div>
        <div className="space-y-2">
          <label htmlFor="confirm-password" className="text-sm font-medium">
            Confirm new password
          </label>
          <PasswordInput
            id="confirm-password"
            value={confirm}
            onChange={setConfirm}
            autoComplete="new-password"
            placeholder="Re-enter your new password"
          />
          {confirm.length > 0 && confirm !== password && (
            <p className="text-xs text-destructive">Passwords do not match.</p>
          )}
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="btn-3d-ink noema-press noema-ripple h-11 w-full text-sm disabled:opacity-60 disabled:pointer-events-none"
        >
          {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {submitting ? 'Resetting your password…' : 'Reset password and sign in'}
        </button>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Using this link signs out all other sessions and activates the new
          password immediately.
        </p>
      </form>
    </AuthFrame>
  )
}
