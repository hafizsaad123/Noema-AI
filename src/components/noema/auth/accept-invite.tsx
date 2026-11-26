'use client'

import { useEffect, useState } from 'react'
import { AuthFrame } from './frame'
import { useRouter } from '@/app/router'
import { useSessionStore } from '@/app/session-store'
import { Check, Loader2 } from 'lucide-react'
import { api, ApiError } from '@/lib/noema/client'
import { stashPendingInvite } from '@/lib/noema/invite'

interface InviteInfo {
  workspaceName: string
  workspaceType: string
  role: string
  invitedByName: string | null
  email: string
  expiresAt: string
}

export function AcceptInviteView() {
  const router = useRouter()
  const token = router.path.replace(/^\/invite\//, '')
  const session = useSessionStore((s) => s.session)
  const refresh = useSessionStore((s) => s.refresh)
  const switchWorkspace = useSessionStore((s) => s.switchWorkspace)

  const [info, setInfo] = useState<InviteInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [accepting, setAccepting] = useState(false)
  const [accepted, setAccepted] = useState(false)
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading')

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const data = await api<InviteInfo>(`/api/team/accept?token=${encodeURIComponent(token)}`)
        if (!cancelled) {
          setInfo(data)
          setLoadState('ready')
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof ApiError ? err.message : 'This invitation could not be loaded.')
          setLoadState('error')
        }
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [token])

  const accept = async () => {
    if (accepting) return
    setAccepting(true)
    setError(null)
    try {
      const data = await api<{ workspaceId: string }>('/api/team/accept', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token }),
      })
      await refresh()
      await switchWorkspace(data.workspaceId)
      setAccepted(true)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not accept the invitation.')
    } finally {
      setAccepting(false)
    }
  }

  const signedInWithRightEmail =
    session?.authenticated !== false &&
    session &&
    info &&
    session.user.email.toLowerCase() === info.email.toLowerCase()
  const signedInWrongEmail = session && info && session.user.email.toLowerCase() !== info.email.toLowerCase()

  return (
    <AuthFrame
      title={info ? `You’re joining ${info.workspaceName}` : 'Join a workspace'}
      subtitle={
        info ? 'Accept your invitation to start collaborating.' : 'Loading your invitation…'
      }
    >
      {loadState === 'loading' && (
        <div className="flex items-center gap-3 py-4 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Checking invitation…
        </div>
      )}

      {loadState === 'error' && (
        <div className="space-y-4">
          <div
            role="alert"
            className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm"
          >
            <p className="font-medium text-destructive">Invitation unavailable</p>
            <p className="mt-1 text-muted-foreground">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => router.go('/')}
            className="btn-3d-outline noema-press h-11 w-full text-sm"
          >
            Back to home
          </button>
        </div>
      )}

      {accepted && (
        <div className="space-y-4">
          <div className="noema-inset rounded-xl p-4 sm:p-5">
            <div className="flex items-center gap-3">
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft"
                aria-hidden="true"
              >
                <Check className="h-4 w-4 text-brand-deep" aria-hidden="true" />
              </span>
              <p className="text-sm font-medium text-foreground">Welcome aboard</p>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              You&apos;ve joined “{info?.workspaceName}”. Your teammate activity and shared knowledge
              are now available in that workspace.
            </p>
          </div>
          <button
            type="button"
            onClick={() => router.go('/app')}
            className="btn-3d-ink noema-press noema-ripple h-11 w-full text-sm"
          >
            Open your workspace
          </button>
        </div>
      )}

      {loadState === 'ready' && info && !accepted && (
        <div className="space-y-6">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
            >
              {error}
            </div>
          )}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2" aria-label="Invitation details">
              <span className="noema-chip max-w-full truncate capitalize" data-tone="brand">
                {info.role}
              </span>
              <span className="noema-chip max-w-full truncate">
                Invited by {info.invitedByName ?? 'A workspace admin'}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Invitation for <span className="break-all font-medium text-foreground">{info.email}</span>
            </p>
          </div>

          {signedInWithRightEmail ? (
            <button
              type="button"
              onClick={accept}
              disabled={accepting}
              className="btn-3d-ink noema-press noema-ripple h-11 w-full text-sm disabled:opacity-60 disabled:pointer-events-none"
            >
              {accepting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {accepting ? 'Joining…' : `Join “${info.workspaceName}”`}
            </button>
          ) : signedInWrongEmail ? (
            <div className="space-y-3">
              <div className="rounded-xl border border-warning/30 bg-warning/5 px-4 py-3 text-sm">
                <p className="font-medium text-warning">Different account</p>
                <p className="mt-1 text-muted-foreground">
                  You&apos;re signed in as {session.user.email}, but this invitation is for{' '}
                  {info.email}. Sign in with the invited email to accept it.
                </p>
              </div>
              <button
                type="button"
                onClick={() => router.go('/sign-in')}
                className="btn-3d-outline noema-press h-11 w-full text-sm"
              >
                Sign in as {info.email}
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm leading-relaxed text-muted-foreground">
                Create an account with{' '}
                <span className="font-medium text-foreground">{info.email}</span> to accept this
                invitation.
              </p>
              <button
                type="button"
                onClick={() => {
                  stashPendingInvite(token)
                  router.go('/sign-up')
                }}
                className="btn-3d-ink noema-press noema-ripple h-11 w-full text-sm"
              >
                Create account
              </button>
              <button
                type="button"
                onClick={() => {
                  stashPendingInvite(token)
                  router.go('/sign-in')
                }}
                className="btn-3d-outline noema-press h-11 w-full text-sm"
              >
                I already have an account
              </button>
            </div>
          )}
          <p className="text-center text-xs text-muted-foreground">
            This invitation reveals no workspace content until you accept it.
          </p>
        </div>
      )}
    </AuthFrame>
  )
}
