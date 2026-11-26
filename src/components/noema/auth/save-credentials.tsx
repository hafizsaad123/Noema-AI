'use client'

// Shared "save your credentials" card + .txt download.
//
// Noema has no email verification and NO password reset — the user's only
// recovery path is the noema-account.txt file, so this card appears right
// after signup (interstitial) and lives permanently in Settings → Profile.

import { Download, FileText, KeyRound, AlertTriangle } from 'lucide-react'

/** Build and download noema-account.txt with the user's exact credentials. */
export function downloadAccountTxt(email: string, password: string, name?: string) {
  const date = new Date().toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
  const lines = [
    'NOEMA — YOUR ACCOUNT',
    '=====================',
    '',
    'Keep this file somewhere safe. Noema AI has no password reset facility,',
    'so this file is the only way back into your account if you forget',
    'your password.',
    '',
    `Name:     ${name || '—'}`,
    `Email:    ${email}`,
    `Password: ${password}`,
    '',
    `Saved on ${date} from noemaa.space-z.ai`,
    '',
    'Sign in any time at: https://noemaa.space-z.ai/#/sign-in',
  ]
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'noema-account.txt'
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export function SaveCredentialsCard({
  email,
  password,
  name,
  onDownload,
  compact = false,
}: {
  email: string
  password: string
  name?: string
  onDownload?: () => void
  compact?: boolean
}) {
  const handleDownload = () => {
    downloadAccountTxt(email, password, name)
    onDownload?.()
  }

  return (
    <section
      className={`noema-topline rounded-2xl border border-brand-deep/30 bg-brand/5 ${compact ? 'p-5' : 'p-6'} noema-shadow-soft`}
      aria-label="Save your account credentials"
    >
      <div className="flex items-start gap-3">
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft"
          aria-hidden="true"
        >
          <KeyRound className="h-4 w-4 text-brand-deep" strokeWidth={2.25} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-foreground">Save your password now</h3>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Noema AI has <strong className="text-foreground">no password reset facility</strong>. If you
            lose your password you cannot recover your account — download this file and keep it safe.
          </p>
        </div>
      </div>

      <div className="mt-4 space-y-2.5">
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5">
          <span className="text-xs font-medium text-muted-foreground">Email</span>
          <span className="truncate font-mono text-xs text-foreground" title={email}>
            {email}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5">
          <span className="text-xs font-medium text-muted-foreground">Password</span>
          <span className="truncate font-mono text-xs text-foreground" title={password}>
            {password}
          </span>
        </div>
      </div>

      <button
        type="button"
        onClick={handleDownload}
        className="btn-3d-ink noema-press noema-ripple mt-4 h-10 w-full text-sm"
      >
        <Download className="h-4 w-4" aria-hidden="true" />
        Save password (.txt)
      </button>

      <p className="mt-3 flex items-center gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
        <AlertTriangle className="h-3 w-3 shrink-0 text-brand-deep" aria-hidden="true" />
        You can always re-download this file from Settings → Profile.
      </p>
    </section>
  )
}

/** Full-screen interstitial shown immediately after account creation. */
export function SaveCredentialsStep({
  email,
  password,
  name,
  onContinue,
}: {
  email: string
  password: string
  name?: string
  onContinue: () => void
}) {
  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3 rounded-xl border border-brand-deep/30 bg-brand/5 px-4 py-3">
        <FileText className="mt-0.5 h-4 w-4 shrink-0 text-brand-deep" aria-hidden="true" />
        <p className="text-xs leading-relaxed text-muted-foreground">
          Your workspace is ready. One important last step —{' '}
          <strong className="text-foreground">save your login details</strong> before you continue.
        </p>
      </div>
      <SaveCredentialsCard email={email} password={password} name={name} />
      <button
        type="button"
        onClick={onContinue}
        className="noema-link mx-auto block text-sm font-medium text-brand-text"
      >
        I saved my password — continue to Noema AI →
      </button>
    </div>
  )
}
