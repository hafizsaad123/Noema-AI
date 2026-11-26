// Settings — profile, appearance, AI & memory, notifications, data & privacy.
// All preference changes PATCH immediately and reconcile with the session.
'use client'

import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useTheme } from 'next-themes'
import { motion, useReducedMotion } from 'framer-motion'
import { toast } from 'sonner'
import {
  AlertTriangle,
  Bell,
  Brain,
  Check,
  Download,
  Moon,
  Palette,
  ShieldCheck,
  ShieldOff,
  Sun,
  Trash2,
  UserRound,
  Zap,
} from 'lucide-react'

import { useRouter } from '@/app/router'
import { useSessionStore } from '@/app/session-store'
import { api, jsonBody, ApiError } from '@/lib/noema/client'
import { SaveCredentialsCard } from '@/components/noema/auth/save-credentials'
import { FadeIn, SPRING, SPRING_POP } from '@/components/noema/shared/motion'
import { PageHeader } from '@/components/noema/shared/page'
import { LoadingRows } from '@/components/noema/shared/states'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'

/** v4 field treatment — white card input with the v5 gold field glow. */
const FIELD_CLASS =
  'noema-field h-10 rounded-xl border-input bg-card px-3.5 shadow-sm focus-visible:outline-none'

/** Wraps a switch so it springs with SPRING_POP whenever its state flips. */
function PopSwitch({ on, children }: { on: boolean; children: ReactNode }) {
  const reduced = useReducedMotion()
  return (
    <motion.span
      className="inline-flex"
      initial={false}
      animate={reduced ? undefined : on ? 'on' : 'off'}
      variants={{
        on: { scale: [1, 1.09, 1] },
        off: { scale: [1, 0.93, 1] },
      }}
      transition={SPRING_POP}
    >
      {children}
    </motion.span>
  )
}

/** A small check that draws itself — selection feedback for radio cards. */
function DrawnCheck({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M5 13l4 4L19 7"
        stroke="currentColor"
        strokeWidth={2.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="noema-draw"
      />
    </svg>
  )
}

type AiAccessMode = 'none' | 'permission' | 'full'

interface Preferences {
  theme: string
  aiMemoryEnabled: boolean
  aiAccessMode: AiAccessMode
  notifyProcessing: boolean
  notifyAgents: boolean
  notifyTeam: boolean
  saveSearchHistory: boolean
}

const DEFAULT_PREFERENCES: Preferences = {
  theme: 'light',
  aiMemoryEnabled: true,
  aiAccessMode: 'permission',
  notifyProcessing: true,
  notifyAgents: true,
  notifyTeam: true,
  saveSearchHistory: false,
}

const AI_ACCESS_OPTIONS = [
  {
    value: 'none',
    icon: ShieldOff,
    title: 'No actions',
    description: 'Read-only. Noema AI answers and drafts, but never creates or changes anything.',
  },
  {
    value: 'permission',
    icon: ShieldCheck,
    title: 'Actions with permission',
    description:
      'Noema AI proposes actions — notes, projects, documents — and waits for your approval before saving anything.',
  },
  {
    value: 'full',
    icon: Zap,
    title: 'Full permission',
    description:
      'Noema AI acts immediately — it creates notes, projects and documents as you ask and tells you what it did.',
  },
] as const

type BooleanPreferenceKey = 'aiMemoryEnabled' | 'notifyProcessing' | 'notifyAgents' | 'notifyTeam' | 'saveSearchHistory'

const SECTIONS = [
  { value: 'profile', label: 'Profile' },
  { value: 'appearance', label: 'Appearance' },
  { value: 'ai-memory', label: 'AI & memory' },
  { value: 'notifications', label: 'Notifications' },
  { value: 'data-privacy', label: 'Data & privacy' },
] as const

function applyThemeClass(theme: 'light' | 'dark') {
  document.documentElement.classList.toggle('dark', theme === 'dark')
  document.documentElement.style.colorScheme = theme
}

export function SettingsView() {
  const router = useRouter()
  const { session, refresh, logout } = useSessionStore()
  const { setTheme } = useTheme()

  const [section, setSection] = useState<string>('profile')
  // Initialize from the session when it is already loaded (direct load of the
  // settings route) so preferences render with server truth immediately.
  const [prefs, setPrefs] = useState<Preferences>(() => ({
    ...DEFAULT_PREFERENCES,
    ...(session?.user.preferences ?? {}),
  }))
  const [savingAiAccess, setSavingAiAccess] = useState(false)

  // Sync from the session (server truth) without discarding in-flight edits.
  const serverPrefs = session?.user.preferences ?? null
  const [syncedPrefs, setSyncedPrefs] = useState<typeof serverPrefs>(serverPrefs)
  if (serverPrefs !== syncedPrefs) {
    setSyncedPrefs(serverPrefs)
    if (serverPrefs) {
      setPrefs({ ...DEFAULT_PREFERENCES, ...serverPrefs })
    }
  }

  // Read the effective theme once, on mount, from the DOM (source of truth
  // for the applied theme) — initialized lazily so SSR never touches the DOM.
  const [theme, setThemeState] = useState<'light' | 'dark'>(() => {
    if (typeof document === 'undefined') return 'light'
    const stored = session?.user.preferences?.theme
    return stored === 'dark' ||
      (stored !== 'light' && document.documentElement.classList.contains('dark'))
      ? 'dark'
      : 'light'
  })

  if (!session) {
    return <LoadingRows rows={3} />
  }

  const patchPreferences = async (payload: Partial<Preferences>): Promise<boolean> => {
    try {
      await api('/api/settings/preferences', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      })
      await refresh()
      return true
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not save the preference.')
      return false
    }
  }

  const togglePreference = async (key: BooleanPreferenceKey) => {
    const next = !prefs[key]
    setPrefs((p) => {
      const updated: Preferences = { ...p }
      updated[key] = next
      return updated
    })
    const ok = await patchPreferences({ [key]: next } as Partial<Preferences>)
    if (!ok) {
      setPrefs((p) => {
        const reverted: Preferences = { ...p }
        reverted[key] = !next
        return reverted
      })
    }
  }

  const chooseAiAccessMode = async (next: AiAccessMode) => {
    if (next === prefs.aiAccessMode || savingAiAccess) return
    const previous = prefs.aiAccessMode
    setSavingAiAccess(true)
    setPrefs((p) => ({ ...p, aiAccessMode: next }))
    const ok = await patchPreferences({ aiAccessMode: next })
    if (!ok) {
      setPrefs((p) => ({ ...p, aiAccessMode: previous }))
    }
    setSavingAiAccess(false)
  }

  const chooseTheme = async (next: 'light' | 'dark') => {
    if (next === theme) return
    setThemeState(next)
    applyThemeClass(next)
    setTheme(next) // Works when a theme provider is mounted; harmless otherwise.
    const ok = await patchPreferences({ theme: next })
    if (!ok) {
      const previous = next === 'light' ? 'dark' : 'light'
      setThemeState(previous)
      applyThemeClass(previous)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace"
        title="Settings"
        description="Manage your profile, preferences and data."
      />

      <Tabs value={section} onValueChange={setSection} className="gap-6 lg:grid lg:grid-cols-[216px_minmax(0,1fr)] lg:gap-10">
        {/* Tab navigation — pill track on mobile, quiet left rail on lg.
            The active pill slides between tabs via a shared layoutId. */}
        <TabsList className="h-auto w-full justify-start gap-1 overflow-x-auto rounded-full bg-accent p-1 noema-scroll lg:flex-col lg:items-stretch lg:gap-1 lg:overflow-visible lg:bg-transparent lg:p-0">
          {SECTIONS.map((s) => (
            <TabsTrigger
              key={s.value}
              value={s.value}
              className="relative flex-none h-auto whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground data-[state=active]:text-foreground lg:w-full lg:justify-start lg:px-4 lg:py-2 lg:text-sm"
            >
              {section === s.value && (
                <motion.span
                  layoutId="settings-tab-pill"
                  className="absolute inset-0 rounded-full bg-[color-mix(in_srgb,var(--brand)_18%,transparent)] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--brand-deep)_22%,transparent)]"
                  transition={SPRING}
                  aria-hidden="true"
                />
              )}
              <span className="relative">{s.label}</span>
            </TabsTrigger>
          ))}
        </TabsList>

        {/* Profile */}
        <TabsContent value="profile">
          <FadeIn className="space-y-6">
            <ProfileSection />
            <AccountCredentialsSection />
            <PasswordSection />
          </FadeIn>
        </TabsContent>

        {/* Appearance */}
        <TabsContent value="appearance">
          <FadeIn className="space-y-6">
            <section className="space-y-1">
              <h2 className="text-base font-semibold text-foreground">Appearance</h2>
              <p className="text-sm text-muted-foreground">
                Choose how Noema AI looks on this account.
              </p>
            </section>
            <section className="rounded-2xl border border-border bg-card p-6 noema-shadow-soft">
              <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Theme">
                {(
                  [
                    { value: 'light', label: 'Light', icon: Sun },
                    { value: 'dark', label: 'Dark', icon: Moon },
                  ] as const
                ).map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={theme === option.value}
                    onClick={() => void chooseTheme(option.value)}
                    className={cn(
                      'flex items-start gap-3 rounded-xl border p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text',
                      theme === option.value
                        ? 'border-brand-deep/45 bg-brand/10'
                        : 'border-border hover:border-brand-deep/40 hover:bg-accent/40'
                    )}
                  >
                    <span
                      className={cn(
                        'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border',
                        theme === option.value
                          ? 'border-brand-deep/25 bg-brand-soft/70 text-brand-text'
                          : 'border-border bg-muted text-muted-foreground'
                      )}
                    >
                      <option.icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block text-sm font-medium text-foreground">{option.label}</span>
                      <span className="block text-xs text-muted-foreground">
                        {option.value === 'light' ? 'Bright canvas, default' : 'Low-light friendly'}
                      </span>
                    </span>
                    {theme === option.value && (
                      <DrawnCheck className="ml-auto h-4 w-4 shrink-0 text-brand-text" />
                    )}
                  </button>
                ))}
              </div>
              <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
                <Palette className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Applies immediately and is remembered on this account.
              </p>
            </section>
          </FadeIn>
        </TabsContent>

        {/* AI & memory */}
        <TabsContent value="ai-memory">
          <FadeIn className="space-y-6">
            <section className="space-y-1">
              <h2 className="text-base font-semibold text-foreground">AI &amp; memory</h2>
              <p className="text-sm text-muted-foreground">
                Control what Noema AI remembers and uses about you.
              </p>
            </section>

            {/* Noema AI access */}
            <section className="space-y-1">
              <h2 className="text-base font-semibold text-foreground">Noema AI access</h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                How much Noema AI may do inside your workspace. Change it anytime — it applies
                everywhere, including the chat.
              </p>
            </section>
            <section
              role="radiogroup"
              aria-label="Noema AI access"
              className={cn(
                'divide-y divide-border rounded-2xl border border-border bg-card noema-shadow-soft transition-opacity',
                savingAiAccess && 'pointer-events-none opacity-60'
              )}
            >
              {AI_ACCESS_OPTIONS.map((option) => {
                const selected = prefs.aiAccessMode === option.value
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => void chooseAiAccessMode(option.value)}
                    className={cn(
                      'flex w-full items-start justify-between gap-4 p-5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text sm:px-6',
                      selected ? 'bg-brand/8' : 'hover:bg-accent/40'
                    )}
                  >
                    <span className="flex min-w-0 items-start gap-3">
                      <span
                        className={cn(
                          'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border',
                          selected
                            ? 'border-brand-deep/25 bg-brand-soft/70 text-brand-text'
                            : 'border-border bg-muted text-muted-foreground'
                        )}
                      >
                        <option.icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-foreground">{option.title}</span>
                        <span className="mt-0.5 block text-sm leading-relaxed text-muted-foreground">
                          {option.description}
                        </span>
                      </span>
                    </span>
                    <span
                      className={cn(
                        'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border',
                        selected ? 'border-primary bg-primary text-primary-foreground' : 'border-input'
                      )}
                      aria-hidden="true"
                    >
                      {selected && <DrawnCheck className="h-3 w-3" />}
                    </span>
                  </button>
                )
              })}
            </section>

            <section className="divide-y divide-border rounded-2xl border border-border bg-card noema-shadow-soft">
              <PreferenceRow
                icon={<Brain className="h-4 w-4" aria-hidden="true" />}
                title="AI memory"
                description="Allow Noema AI to use your workspace context across features. Turning this off disables personalized context in answers."
                checked={prefs.aiMemoryEnabled}
                onToggle={() => void togglePreference('aiMemoryEnabled')}
              />
              <PreferenceRow
                icon={<Check className="h-4 w-4" aria-hidden="true" />}
                title="Save search history"
                description="Keep a private log of your searches in activity. Off by default."
                checked={prefs.saveSearchHistory}
                onToggle={() => void togglePreference('saveSearchHistory')}
              />
            </section>
            <p className="flex items-start gap-2 noema-inset p-4 text-xs leading-relaxed text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-text" aria-hidden="true" />
              Noema AI does not build hidden profiles. Memory is your workspace content plus these
              explicit preferences — nothing else. Access modes apply to every Noema AI surface —
              chat, dashboard and agents.
            </p>
          </FadeIn>
        </TabsContent>

        {/* Notifications */}
        <TabsContent value="notifications">
          <FadeIn className="space-y-6">
            <section className="space-y-1">
              <h2 className="text-base font-semibold text-foreground">Notifications</h2>
              <p className="text-sm text-muted-foreground">
                Choose what Noema AI notifies you about.
              </p>
            </section>
            <section className="divide-y divide-border rounded-2xl border border-border bg-card noema-shadow-soft">
              <PreferenceRow
                icon={<Bell className="h-4 w-4" aria-hidden="true" />}
                title="Processing completed or failed"
                description="When knowledge items finish processing or something goes wrong."
                checked={prefs.notifyProcessing}
                onToggle={() => void togglePreference('notifyProcessing')}
              />
              <PreferenceRow
                icon={<Bell className="h-4 w-4" aria-hidden="true" />}
                title="Agent tasks"
                description="When agent tasks complete or need your approval."
                checked={prefs.notifyAgents}
                onToggle={() => void togglePreference('notifyAgents')}
              />
              <PreferenceRow
                icon={<Bell className="h-4 w-4" aria-hidden="true" />}
                title="Team"
                description="Team invitations and membership changes."
                checked={prefs.notifyTeam}
                onToggle={() => void togglePreference('notifyTeam')}
              />
            </section>
          </FadeIn>
        </TabsContent>

        {/* Data & privacy */}
        <TabsContent value="data-privacy">
          <FadeIn className="space-y-6">
            <DataPrivacySection
              onDeleted={async () => {
                await logout()
                router.go('/')
                toast('Account deleted')
              }}
            />
          </FadeIn>
        </TabsContent>
      </Tabs>
    </div>
  )
}

/** The user's exact sign-in credentials — Noema's replacement for a reset flow. */
function AccountCredentialsSection() {
  const { session } = useSessionStore()
  const [creds, setCreds] = useState<{
    email: string
    password: string | null
    name: string
    google: boolean
  } | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    api<{ email?: string; password?: string | null; name?: string; google?: boolean }>(
      '/api/account/credentials'
    )
      .then((data) => {
        if (!cancelled) {
          setCreds({
            email: data.email ?? '',
            password: data.password ?? null,
            name: data.name ?? '',
            google: Boolean(data.google),
          })
        }
      })
      .catch(() => {
        if (!cancelled) setCreds(null)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (loading || !session) {
    return (
      <>
        <section className="space-y-1">
          <h2 className="text-base font-semibold text-foreground">Your login details</h2>
          <p className="text-sm text-muted-foreground">
            Noema AI has no password reset — download your credentials and keep them safe.
          </p>
        </section>
        <section className="rounded-2xl border border-border bg-card p-6 noema-shadow-soft">
          <div className="noema-skeleton h-10 w-2/3 rounded-xl" aria-hidden="true" />
        </section>
      </>
    )
  }

  return (
    <>
      <section className="space-y-1">
        <h2 className="text-base font-semibold text-foreground">Your login details</h2>
        <p className="text-sm text-muted-foreground">
          Noema AI has no password reset facility — this is the only copy of your password. Download it
          and keep the file safe.
        </p>
      </section>
      {creds?.password ? (
        <SaveCredentialsCard email={creds.email} password={creds.password} name={creds.name} compact />
      ) : creds?.google ? (
        <section className="rounded-2xl border border-border bg-card p-6 noema-shadow-soft">
          <p className="text-sm leading-relaxed text-muted-foreground">
            You signed in with <strong className="text-foreground">Google</strong> — use the
            “Continue with Google” button on the sign-in page; there is no Noema password to
            keep safe. Want email sign-in too? Set a password in the Password section below.
          </p>
        </section>
      ) : (
        <section className="rounded-2xl border border-border bg-card p-6 noema-shadow-soft">
          <p className="text-sm leading-relaxed text-muted-foreground">
            This account was created before password saving was introduced, so your original
            password isn&apos;t stored. Set a new password below once — after that it will always be
            visible and downloadable here.
          </p>
        </section>
      )}
    </>
  )
}

function ProfileSection() {
  const { session, refresh } = useSessionStore()
  const [name, setName] = useState(session?.user.name ?? '')
  const [saving, setSaving] = useState(false)

  if (!session) return null

  const save = async () => {
    const trimmed = name.trim()
    if (!trimmed || trimmed === (session.user.name ?? '') || saving) return
    setSaving(true)
    try {
      await api('/api/settings/profile', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: trimmed }),
      })
      await refresh()
      toast.success('Profile updated')
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not update your profile.')
    } finally {
      setSaving(false)
    }
  }

  const initial = (session.user.name ?? session.user.email).charAt(0).toUpperCase()

  return (
    <>
      <section className="space-y-1">
        <h2 className="text-base font-semibold text-foreground">Profile</h2>
        <p className="text-sm text-muted-foreground">How you appear in this workspace.</p>
      </section>
      <section className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-6 noema-shadow-soft sm:flex-row sm:items-start">
        <span
          className="noema-glow-sm flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-lg font-semibold text-white shadow-sm"
          style={{ backgroundColor: session.user.avatarColor }}
          aria-hidden="true"
        >
          {initial}
        </span>
        <form
          className="flex-1 space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="settings-name" className="text-sm font-medium">
              Name
            </Label>
            <Input
              id="settings-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              className={FIELD_CLASS}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="settings-email" className="text-sm font-medium">
              Email
            </Label>
            <Input
              id="settings-email"
              value={session.user.email}
              readOnly
              aria-describedby="settings-email-note"
              className={`${FIELD_CLASS} bg-muted/60 text-muted-foreground shadow-none`}
            />
            <p id="settings-email-note" className="text-xs text-muted-foreground">
              Your email is used for sign-in and cannot be changed here.
            </p>
          </div>
          <Button type="submit" size="sm" className="noema-ripple" disabled={!name.trim() || name.trim() === (session.user.name ?? '') || saving}>
            {saving ? 'Saving…' : 'Save changes'}
          </Button>
        </form>
      </section>
    </>
  )
}

function PasswordSection() {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Google accounts that never set a Noema password: there is no "current
  // password" to confirm — a signed-in session sets their first one here.
  const [neverHadPassword, setNeverHadPassword] = useState(false)

  useEffect(() => {
    let cancelled = false
    api<{ password?: string | null; google?: boolean }>('/api/account/credentials')
      .then((data) => {
        if (!cancelled) setNeverHadPassword(Boolean(data.google) && !data.password)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  const valid =
    (neverHadPassword || currentPassword.length > 0) &&
    newPassword.length >= 8 &&
    newPassword === confirmPassword

  const submit = async () => {
    if (!valid || saving) return
    setSaving(true)
    setError(null)
    try {
      await api('/api/settings/profile', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(
          neverHadPassword ? { newPassword } : { currentPassword, newPassword }
        ),
      })
      toast.success(neverHadPassword ? 'Password set' : 'Password updated')
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      if (neverHadPassword) setNeverHadPassword(false)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update your password.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <section className="space-y-1">
        <h2 className="text-base font-semibold text-foreground">Password</h2>
        <p className="text-sm text-muted-foreground">
          {neverHadPassword
            ? 'Set a password to also sign in with email (Google sign-in keeps working).'
            : 'Change the password you use to sign in.'}
        </p>
      </section>
      <section className="rounded-2xl border border-border bg-card p-6 noema-shadow-soft">
        <form
          className="max-w-md space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          {!neverHadPassword && (
            <div className="space-y-2">
              <Label htmlFor="current-password" className="text-sm font-medium">
                Current password
              </Label>
              <Input
                id="current-password"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
                required
                className={FIELD_CLASS}
              />
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="new-password" className="text-sm font-medium">
              New password
            </Label>
            <Input
              id="new-password"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              minLength={8}
              required
              className={FIELD_CLASS}
            />
            {newPassword.length > 0 && newPassword.length < 8 && (
              <p className="text-xs text-muted-foreground">Must be at least 8 characters.</p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirm-password" className="text-sm font-medium">
              Confirm new password
            </Label>
            <Input
              id="confirm-password"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              required
              className={FIELD_CLASS}
            />
            {confirmPassword.length > 0 && confirmPassword !== newPassword && (
              <p className="text-xs text-destructive">Passwords do not match.</p>
            )}
          </div>
          {error && (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" size="sm" className="noema-ripple" disabled={!valid || saving}>
            {saving ? 'Updating…' : 'Update password'}
          </Button>
        </form>
      </section>
    </>
  )
}

function PreferenceRow({
  icon,
  title,
  description,
  checked,
  onToggle,
}: {
  icon: ReactNode
  title: string
  description: string
  checked: boolean
  onToggle: () => void
}) {
  return (
    <div className="flex items-start justify-between gap-4 p-5 sm:px-6">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-accent text-muted-foreground">
          {icon}
        </span>
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">{title}</p>
          <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{description}</p>
        </div>
      </div>
      <PopSwitch on={checked}>
        <Switch checked={checked} onCheckedChange={onToggle} aria-label={title} className="mt-1 shrink-0" />
      </PopSwitch>
    </div>
  )
}

function DataPrivacySection({ onDeleted }: { onDeleted: () => void | Promise<void> }) {
  const { session, refresh } = useSessionStore()
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  if (!session) return null

  const activeWorkspace = session.workspaces.find((w) => w.id === session.activeWorkspaceId)

  const deleteAccount = async () => {
    if (!password || deleting) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await api('/api/settings/delete-account', jsonBody({ password }))
      await onDeleted()
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : 'Could not delete your account.')
      setDeleting(false)
    }
  }

  return (
    <>
      <section className="space-y-1">
        <h2 className="text-base font-semibold text-foreground">Data &amp; privacy</h2>
        <p className="text-sm text-muted-foreground">
          Your data belongs to you — take it with you or delete it.
        </p>
      </section>

      {/* Workspace context */}
      <section className="flex flex-wrap items-center gap-x-8 gap-y-4 rounded-2xl border border-border bg-card p-6 noema-shadow-soft">
        <div>
          <p className="noema-label mb-1">Active workspace</p>
          <p className="text-sm font-medium text-foreground">{activeWorkspace?.name ?? 'Personal workspace'}</p>
        </div>
        <div>
          <p className="noema-label mb-1">Type</p>
          <p className="text-sm font-medium capitalize text-foreground">{activeWorkspace?.type ?? 'personal'}</p>
        </div>
        <div>
          <p className="noema-label mb-1">Your role</p>
          <p className="text-sm font-medium capitalize text-foreground">{activeWorkspace?.role ?? 'owner'}</p>
        </div>
        <Button variant="ghost" size="sm" className="ml-auto" onClick={() => void refresh()}>
          <UserRound className="h-4 w-4" aria-hidden="true" /> Refresh session
        </Button>
      </section>

      {/* Export */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-card p-6 noema-shadow-soft">
        <div className="max-w-md">
          <p className="text-sm font-medium text-foreground">Export your data</p>
          <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">
            Download everything in this workspace as JSON.
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => window.open('/api/settings/export', '_blank')}
        >
          <Download className="h-4 w-4" aria-hidden="true" /> Export data
        </Button>
      </section>

      {/* Delete account */}
      <section className="rounded-2xl border border-destructive/25 bg-card p-6 noema-shadow-soft">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-md">
            <p className="text-sm font-medium text-destructive">Delete account</p>
            <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">
              Permanently deletes your account, personal workspaces and all their content. Team
              workspaces you own must be transferred first.
            </p>
          </div>
          <Button
            variant="outline"
            className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={() => {
              setPassword('')
              setDeleteError(null)
              setDeleteOpen(true)
            }}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" /> Delete account
          </Button>
        </div>
      </section>

      {/* Delete confirmation */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent className="rounded-2xl bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-destructive" aria-hidden="true" />
              Delete your account?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes your account, personal workspaces and all their content.
              This action cannot be undone. Enter your password to confirm.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Label htmlFor="delete-password" className="text-sm font-medium">
              Password
            </Label>
            <Input
              id="delete-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              autoFocus
              className={FIELD_CLASS}
            />
            {deleteError && (
              <p role="alert" className="text-sm text-destructive">
                {deleteError}
              </p>
            )}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={!password || deleting}
              onClick={(e) => {
                e.preventDefault()
                void deleteAccount()
              }}
            >
              {deleting ? 'Deleting…' : 'Delete my account'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
