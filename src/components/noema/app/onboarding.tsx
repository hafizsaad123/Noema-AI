// Onboarding — a light three-step setup flow for new workspaces.
'use client'

import { useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useRouter } from '@/app/router'
import { useSessionStore } from '@/app/session-store'
import { api, jsonBody } from '@/lib/noema/client'
import { NoemaLogo } from '@/components/noema/shared/logo'
import { EASE, SPRING } from '@/components/noema/shared/motion'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { ArrowLeft, ArrowRight, FilePlus2, Loader2, MessageSquareText, Upload } from 'lucide-react'

const USE_CASES = [
  { value: 'founder', label: 'Founder / operator' },
  { value: 'researcher', label: 'Researcher / analyst' },
  { value: 'product', label: 'Product / design' },
  { value: 'consultant', label: 'Consultant / strategist' },
  { value: 'writer', label: 'Writer' },
  { value: 'student', label: 'Student' },
  { value: 'other', label: 'Other' },
]

const STARTER_ACTIONS = [
  {
    icon: FilePlus2,
    title: 'Add a note',
    description: 'Capture a thought in seconds.',
    path: '/app/knowledge/new',
  },
  {
    icon: Upload,
    title: 'Upload a document',
    description: 'Files are extracted and summarized automatically.',
    path: '/app/knowledge/new?tab=upload',
  },
  {
    icon: MessageSquareText,
    title: 'Ask a question',
    description: 'Get grounded answers with citations.',
    path: '/app/ask',
  },
]

export function OnboardingView() {
  const router = useRouter()
  const { session, refresh, switchWorkspace } = useSessionStore()
  const reduced = useReducedMotion()
  // Shared step-panel transition — spring in, quick curve out (mode="wait").
  const stepInitial = reduced ? false : { opacity: 0, y: 14 }
  const stepExit = {
    opacity: 0,
    y: reduced ? 0 : -10,
    transition: { duration: reduced ? 0 : 0.16, ease: EASE },
  }

  const [step, setStep] = useState(1)
  const [useCase, setUseCase] = useState<string | null>(session?.user.useCase ?? null)
  const [teamMode, setTeamMode] = useState(false)
  const [teamName, setTeamName] = useState('')
  const [creating, setCreating] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const [skipping, setSkipping] = useState(false)

  const createTeam = async () => {
    const name = teamName.trim()
    if (!name || creating) return
    setCreating(true)
    try {
      const res = await api<{ id: string }>('/api/workspaces', jsonBody({ name, type: 'team' }))
      await refresh()
      await switchWorkspace(res.id)
      toast.success(`Team workspace "${name}" created`)
      setStep(3)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not create the workspace')
    } finally {
      setCreating(false)
    }
  }

  const finish = async () => {
    if (finishing) return
    setFinishing(true)
    try {
      await api(
        '/api/onboarding',
        jsonBody({ ...(useCase ? { useCase } : {}), completed: true })
      )
      await refresh()
      toast.success('Welcome to Noema AI')
      router.go('/app')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save your setup')
      setFinishing(false)
    }
  }

  const skip = async () => {
    if (skipping) return
    setSkipping(true)
    try {
      await api('/api/onboarding', jsonBody({ skipped: true }))
      await refresh()
      router.go('/app')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not skip setup')
      setSkipping(false)
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col items-center gap-6 py-4 sm:py-8">
      <NoemaLogo size={22} />

      <div className="noema-panel noema-topline noema-rise w-full px-5 py-6 sm:px-8 sm:py-8">
        <div className="space-y-6">
          {/* Step indicator — gold segments filling as you go */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="noema-label">{`Step ${step} of 3`}</p>
              <p className="text-xs font-medium text-muted-foreground">
                {step === 1 ? 'About you' : step === 2 ? 'Workspace' : 'First steps'}
              </p>
            </div>
            <div className="noema-progress" aria-hidden="true">
              <div className="noema-progress-bar" style={{ width: `${(step / 3) * 100}%` }} />
            </div>
          </div>

          {/* Steps — one panel at a time, spring transition between them */}
          <AnimatePresence mode="wait" initial={false}>
          {/* Step 1 — use case */}
          {step === 1 && (
            <motion.div
              key="step-1"
              initial={stepInitial}
              animate={{ opacity: 1, y: 0 }}
              exit={stepExit}
              transition={reduced ? { duration: 0 } : SPRING}
              className="space-y-5"
            >
              <div>
                <h1 className="noema-display-sm text-[1.55rem] text-foreground">What brings you to Noema AI?</h1>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  This helps us tailor your workspace. You can change it later in settings.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Use case">
                {USE_CASES.map((u) => (
                  <button
                    key={u.value}
                    type="button"
                    role="radio"
                    aria-checked={useCase === u.value}
                    onClick={() => setUseCase(u.value)}
                    className={cn(
                      'noema-lift rounded-xl border px-4 py-3 text-left text-sm transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      useCase === u.value
                        ? 'border-brand-deep/50 bg-brand-soft/70 font-medium text-foreground'
                        : 'border-border bg-card text-foreground hover:border-brand-deep/35 hover:bg-brand-soft/40'
                    )}
                  >
                    {u.label}
                  </button>
                ))}
              </div>
              <div className="flex justify-end">
                <Button onClick={() => setStep(2)} className="btn-3d noema-press noema-ripple h-11 px-5">
                  Continue
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </motion.div>
          )}

          {/* Step 2 — workspace */}
          {step === 2 && (
            <motion.div
              key="step-2"
              initial={stepInitial}
              animate={{ opacity: 1, y: 0 }}
              exit={stepExit}
              transition={reduced ? { duration: 0 } : SPRING}
              className="space-y-5"
            >
              <div>
                <h1 className="noema-display-sm text-[1.55rem] text-foreground">Set up your workspace</h1>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  Work solo, or share knowledge with a team.
                </p>
              </div>
              <div className="grid gap-3">
                <button
                  type="button"
                  aria-pressed={!teamMode}
                  onClick={() => setTeamMode(false)}
                  className={cn(
                    'noema-lift flex items-start gap-3 rounded-xl border p-4 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    !teamMode
                      ? 'border-brand-deep/50 bg-brand-soft/70'
                      : 'border-border bg-card hover:border-brand-deep/35 hover:bg-brand-soft/40'
                  )}
                >
                  <span
                    className={cn(
                      'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 transition-colors',
                      !teamMode ? 'border-brand-deep' : 'border-input'
                    )}
                    aria-hidden="true"
                  >
                    {!teamMode && <span className="h-2 w-2 rounded-full bg-brand-deep" />}
                  </span>
                  <span>
                    <span className="block text-sm font-medium text-foreground">Individual workspace</span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                      Personal and private. You already have a personal workspace.
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  aria-pressed={teamMode}
                  onClick={() => setTeamMode(true)}
                  className={cn(
                    'noema-lift flex items-start gap-3 rounded-xl border p-4 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    teamMode
                      ? 'border-brand-deep/50 bg-brand-soft/70'
                      : 'border-border bg-card hover:border-brand-deep/35 hover:bg-brand-soft/40'
                  )}
                >
                  <span
                    className={cn(
                      'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 transition-colors',
                      teamMode ? 'border-brand-deep' : 'border-input'
                    )}
                    aria-hidden="true"
                  >
                    {teamMode && <span className="h-2 w-2 rounded-full bg-brand-deep" />}
                  </span>
                  <span>
                    <span className="block text-sm font-medium text-foreground">Team workspace</span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">
                      Shared knowledge with roles for your team.
                    </span>
                  </span>
                </button>
              </div>

              {teamMode && (
                <div className="noema-inset space-y-3 p-4">
                  <div className="space-y-2">
                    <Label htmlFor="team-workspace-name">Team workspace name</Label>
                    <Input
                      id="team-workspace-name"
                      value={teamName}
                      onChange={(e) => setTeamName(e.target.value)}
                      placeholder="e.g. Acme Team"
                      className="h-11 rounded-xl"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void createTeam()
                      }}
                    />
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Continue below to create it — skipping ahead would leave you without a team workspace.
                    </p>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between">
                <Button variant="ghost" className="h-11 rounded-xl" onClick={() => setStep(1)}>
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Back
                </Button>
                {teamMode ? (
                  <Button
                    onClick={() => void createTeam()}
                    disabled={!teamName.trim() || creating}
                    className="btn-3d noema-press noema-ripple h-11 px-5"
                  >
                    {creating && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                    Create team workspace
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                ) : (
                  <Button onClick={() => setStep(3)} className="btn-3d noema-press noema-ripple h-11 px-5">
                    Continue
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                )}
              </div>
            </motion.div>
          )}

          {/* Step 3 — first steps */}
          {step === 3 && (
            <motion.div
              key="step-3"
              initial={stepInitial}
              animate={{ opacity: 1, y: 0 }}
              exit={stepExit}
              transition={reduced ? { duration: 0 } : SPRING}
              className="space-y-5"
            >
              <div className="flex items-start gap-3.5">
                <span
                  className="noema-pop flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-brand-deep/25 bg-brand-soft/70"
                  aria-hidden="true"
                >
                  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none">
                    <path
                      d="M5 13l4 4L19 7"
                      stroke="var(--brand-deep)"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="noema-draw"
                    />
                  </svg>
                </span>
                <div>
                  <h1 className="noema-display-sm text-[1.55rem] text-foreground">Three ways to begin</h1>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    Everything you add becomes searchable, summarized, and answerable.
                  </p>
                </div>
              </div>
              <div className="grid gap-3">
                {STARTER_ACTIONS.map((c) => (
                  <a
                    key={c.title}
                    href={`#${c.path}`}
                    className="noema-card noema-sheen group flex items-start gap-3.5 p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-brand-deep/25 bg-brand-soft/70 text-brand-text"
                      aria-hidden="true"
                    >
                      <c.icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-foreground">{c.title}</span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{c.description}</span>
                    </span>
                    <ArrowRight
                      className="mt-3 h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </a>
                ))}
              </div>
              <div className="flex items-center justify-between">
                <Button variant="ghost" className="h-11 rounded-xl" onClick={() => setStep(2)}>
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Back
                </Button>
                <Button onClick={() => void finish()} disabled={finishing} className="btn-3d noema-press noema-ripple h-11 px-5">
                  {finishing && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  Finish
                </Button>
              </div>
            </motion.div>
          )}
          </AnimatePresence>
        </div>
      </div>

      <button
        type="button"
        onClick={() => void skip()}
        disabled={skipping}
        className="text-sm text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline disabled:opacity-60"
      >
        Skip for now
      </button>
    </div>
  )
}
