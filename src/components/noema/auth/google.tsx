'use client'

// "Continue with Google" — Google SSO through Supabase Auth, bridged into the
// Noema session.
//
// Flow (all client-side; the SPA is hash-routed behind "/"):
//   1. GoogleButton → supabase.auth.signInWithOAuth(provider: 'google',
//      redirectTo: <origin>/) → the browser goes to Google's consent screen.
//   2. Google returns to Supabase, which redirects back to
//      https://<origin>/?code=<one-time PKCE code>.
//   3. GoogleAuthCallback (mounted in page.tsx) detects the code, exchanges it
//      for a Supabase session, and POSTs the session's access token to
//      /api/auth/google.
//   4. The API verifies the token against the Supabase Auth server and issues
//      a normal Noema session (cookie + Bearer token) — identical to an
//      email/password sign-in from there on.
//
// Full setup (Google Cloud Console + Supabase dashboard):
// see supabase/SETUP.md.

import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Loader2 } from 'lucide-react'
import { createClient } from '@/utils/supabase/client'
import { useRouter } from '@/app/router'
import { useSessionStore } from '@/app/session-store'
import { api, ApiError } from '@/lib/noema/client'
import { setAuthToken } from '@/lib/noema/auth-token'
import { takePendingInvite } from '@/lib/noema/invite'

// Captured at module load. The SPA's hash router normalizes a bare URL like
// "/?code=…" to "#/" via window.location.replace on mount, which strips the
// query string BEFORE any effect can read it — so the one-time OAuth params
// are grabbed the moment this chunk evaluates (before React runs at all).
// Supabase returns to "/?code=<one-time PKCE code>" (or ?error=… on failure).
const INITIAL_OAUTH_RETURN: { code: string | null; oauthError: string | null } = (() => {
  if (typeof window === 'undefined') return { code: null, oauthError: null }
  try {
    const params = new URLSearchParams(window.location.search)
    const code = params.get('code')
    const oauthError = params.get('error_description') ?? params.get('error')
    return { code: code ?? null, oauthError: oauthError ?? null }
  } catch {
    return { code: null, oauthError: null }
  }
})()

/** Kick off the Google OAuth flow. Resolves only if the redirect failed. */
export async function startGoogleSignIn(): Promise<void> {
  const supabase = createClient()
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      // Supabase returns to the SPA root with ?code=<one-time PKCE code>.
      redirectTo: `${window.location.origin}/`,
      queryParams: { prompt: 'select_account' },
    },
  })
  // A successful call points the browser at Google — execution never returns.
  if (error) throw error
}

/** The four-colour Google "G". */
function GoogleLogo({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  )
}

/**
 * "Continue with Google" button for the sign-in / sign-up frames. Shows a
 * helpful, actionable message when the provider is not enabled yet.
 */
export function GoogleButton({ label = 'Continue with Google' }: { label?: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const start = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await startGoogleSignIn()
      // On success the browser leaves for Google — nothing else to do here.
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not start Google sign-in.'
      setError(
        /provider.*(not enabled|is not)|unsupported provider/i.test(message)
          ? 'Google sign-in is not enabled on this project yet. Enable the Google provider in Supabase (Authentication → Sign In / Providers) — the full walkthrough is in supabase/SETUP.md.'
          : message,
      )
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => void start()}
        disabled={busy}
        className="noema-press flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-input bg-card px-3.5 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-60 disabled:pointer-events-none"
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <GoogleLogo className="h-4 w-4" />
        )}
        {busy ? 'Redirecting to Google…' : label}
      </button>
      {error && (
        <p
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm leading-relaxed text-destructive"
        >
          {error}
        </p>
      )}
    </div>
  )
}

/** Thin "or …" divider between the Google button and the email form. */
export function AuthDivider({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-3" aria-hidden="true">
      <span className="h-px flex-1 bg-border" />
      <span className="text-xs uppercase tracking-wide text-muted-foreground">{label}</span>
      <span className="h-px flex-1 bg-border" />
    </div>
  )
}

/**
 * Mounted once in page.tsx. Detects the OAuth return (?code=… / ?error=…),
 * runs the PKCE exchange, bridges the Supabase session into a Noema session,
 * and lands the user in the workspace. While bridging, a full-screen overlay
 * keeps the marketing page from flashing; failures show a clear, retryable
 * error card.
 */
export function GoogleAuthCallback() {
  const router = useRouter()
  const refresh = useSessionStore((s) => s.refresh)
  const [status, setStatus] = useState<'idle' | 'working' | 'error'>('idle')
  const [message, setMessage] = useState('')
  const startedRef = useRef(false)

  useEffect(() => {
    if (startedRef.current) return
    // Prefer the params captured at load; fall back to the live URL (covers a
    // return with a hash already present, e.g. "/?code=…#/sign-in").
    let code = INITIAL_OAUTH_RETURN.code
    let oauthError = INITIAL_OAUTH_RETURN.oauthError
    if (!code && !oauthError) {
      const params = new URLSearchParams(window.location.search)
      code = params.get('code')
      oauthError = params.get('error_description') ?? params.get('error')
    }
    if (!code && !oauthError) return
    startedRef.current = true
    setStatus('working')

    const run = async () => {
      try {
        if (oauthError) throw new Error(decodeURIComponent(oauthError))

        const supabase = createClient()
        let accessToken: string | null = null

        // Exchange the one-time PKCE code for a Supabase session.
        if (code) {
          try {
            const { data, error } = await supabase.auth.exchangeCodeForSession(code)
            if (!error && data.session) accessToken = data.session.access_token
          } catch {
            // Already exchanged (e.g. a refresh replayed the URL) — fall through.
          }
        }
        if (!accessToken) {
          const { data } = await supabase.auth.getSession()
          accessToken = data.session?.access_token ?? null
        }
        if (!accessToken) {
          throw new Error(
            'Google sign-in could not be completed. If this keeps happening, make sure this site’s address is listed under Authentication → URL Configuration → Redirect URLs in the Supabase dashboard (see supabase/SETUP.md), then try again.',
          )
        }

        // Bridge: Supabase session → Noema session (verified server-side).
        const data = await api<{ onboarded?: boolean; token?: string }>('/api/auth/google', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ accessToken }),
        })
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
        setStatus('idle')
      } catch (err) {
        setStatus('error')
        setMessage(err instanceof Error || err instanceof ApiError ? err.message : 'Google sign-in failed. Please try again.')
      } finally {
        // Strip the one-time OAuth params from the address bar either way.
        window.history.replaceState({}, '', window.location.pathname + window.location.hash)
      }
    }

    void run()
  }, [refresh, router])

  if (status === 'idle') return null

  return (
    <div
      className="fixed inset-0 z-100 flex items-center justify-center bg-background/80 p-6 backdrop-blur-sm"
      role="status"
      aria-live="polite"
    >
      <div className="noema-shadow-soft w-full max-w-sm rounded-2xl border border-border bg-card p-6 text-center">
        {status === 'working' ? (
          <>
            <Loader2 className="mx-auto h-6 w-6 animate-spin text-brand-deep" aria-hidden="true" />
            <h2 className="mt-4 text-base font-semibold text-foreground">
              Completing Google sign-in…
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Signing you into Noema AI — just a moment.
            </p>
          </>
        ) : (
          <>
            <AlertTriangle className="mx-auto h-6 w-6 text-brand-deep" aria-hidden="true" />
            <h2 className="mt-4 text-base font-semibold text-foreground">Google sign-in failed</h2>
            <p className="mt-1 text-left text-sm leading-relaxed text-muted-foreground">{message}</p>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  setStatus('idle')
                  void startGoogleSignIn().catch(() => {
                    setStatus('error')
                    setMessage('Could not start Google sign-in. Please try again.')
                  })
                }}
                className="btn-3d-ink noema-press noema-ripple h-10 w-full text-sm"
              >
                Try again
              </button>
              <a
                href="#/sign-in"
                onClick={() => setStatus('idle')}
                className="noema-link inline-block py-1 text-sm font-medium text-brand-text"
              >
                Sign in with email instead
              </a>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
