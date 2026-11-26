// Public form submit view — renders OUTSIDE the app shell, in the light
// porcelain theme: a gold mesh band, a centered white card, Google-Forms-style
// questions, inline validation and an animated success state.
'use client'

import { useState, type FormEvent } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { motion } from 'framer-motion'
import { Check, CircleAlert, Inbox, Star } from 'lucide-react'

import { useRouter } from '@/app/router'
import { api, jsonBody, ApiError } from '@/lib/noema/client'
import {
  DEFAULT_RATING_MAX,
  DEFAULT_SCALE_MAX,
  isAnswerFilled,
  type FormAnswerValue,
  type FormQuestion,
  type PublicFormData,
} from '@/lib/noema/forms'
import { cn } from '@/lib/utils'
import { EASE } from '@/components/noema/shared/motion'
import { NoemaMark } from '@/components/noema/shared/logo'
import { SkeletonBlock } from '@/components/noema/shared/states'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

export function FormSubmitView() {
  const router = useRouter()
  // Public hash route: #/f/<slug>
  const slug = router.path.startsWith('/f/')
    ? router.path.slice(3).split('/')[0] || null
    : null

  const [answers, setAnswers] = useState<Record<string, FormAnswerValue>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitted, setSubmitted] = useState(false)

  const formQuery = useQuery({
    queryKey: ['public-form', slug],
    queryFn: () => api<{ form: PublicFormData }>(`/api/public/forms/${slug}`),
    enabled: !!slug,
    retry: false,
  })

  const submitMutation = useMutation({
    mutationFn: (payload: { questionId: string; value: FormAnswerValue }[]) =>
      api(`/api/public/forms/${slug}/responses`, jsonBody({ answers: payload })),
    onSuccess: () => {
      setSubmitted(true)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not submit your response.')
    },
  })

  const form = formQuery.data?.form

  const setAnswer = (questionId: string, value: FormAnswerValue) => {
    setAnswers((prev) => ({ ...prev, [questionId]: value }))
    setErrors((prev) => {
      if (!prev[questionId]) return prev
      const next = { ...prev }
      delete next[questionId]
      return next
    })
  }

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!form || submitted) return
    const nextErrors: Record<string, string> = {}
    for (const q of form.questions) {
      if (q.required && !isAnswerFilled(q, answers[q.id])) {
        nextErrors[q.id] = 'This question is required.'
      }
    }
    setErrors(nextErrors)

    const firstMissing = form.questions.find((q) => nextErrors[q.id])
    if (firstMissing) {
      document
        .getElementById(`q-${firstMissing.id}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      const control = document.getElementById(`q-input-${firstMissing.id}`)
      if (control instanceof HTMLElement) control.focus()
      return
    }

    const payload = form.questions.flatMap((q) => {
      const value = answers[q.id]
      return isAnswerFilled(q, value) ? [{ questionId: q.id, value }] : []
    })
    submitMutation.mutate(payload)
  }

  const reset = () => {
    setAnswers({})
    setErrors({})
    setSubmitted(false)
  }

  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      {/* Gold mesh brand band */}
      <header className="noema-mesh">
        <div className="mx-auto flex h-28 max-w-2xl items-center justify-center px-4">
          <a
            href="#/"
            className="flex items-center gap-2 text-sm font-semibold text-foreground/70 transition-colors hover:text-brand-text"
            aria-label="Noema AI home"
          >
            <NoemaMark size={22} />
            Noema AI
          </a>
        </div>
      </header>

      <main className="relative mx-auto w-full max-w-2xl px-4 pb-24 sm:px-6">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: EASE }}
          className="noema-topline relative z-10 -mt-14 rounded-2xl border border-border bg-card p-6 shadow-[var(--shadow-pop)] sm:p-10"
        >
          {!slug ? (
            <NotFoundCard />
          ) : formQuery.isLoading ? (
            <LoadingCard />
          ) : formQuery.isError || !form ? (
            formQuery.error instanceof ApiError && formQuery.error.status === 404 ? (
              <NotFoundCard />
            ) : (
              <div className="flex flex-col items-center gap-3 py-8 text-center">
                <p className="text-base font-semibold text-foreground">Could not load this form.</p>
                <p className="text-sm text-muted-foreground">
                  Something went wrong on our side. Please try again.
                </p>
                <Button variant="outline" onClick={() => void formQuery.refetch()}>
                  Try again
                </Button>
              </div>
            )
          ) : form.status !== 'open' ? (
            <ClosedCard />
          ) : submitted ? (
            <SuccessCard onReset={reset} />
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-8">
              <div className="space-y-2">
                <h1 className="text-2xl font-semibold tracking-[-0.02em] text-foreground">
                  {form.title}
                </h1>
                {form.description && (
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {form.description}
                  </p>
                )}
              </div>
              <hr className="noema-hr" aria-hidden="true" />
              <div className="space-y-8">
                {form.questions.map((question, i) => (
                  <QuestionField
                    key={question.id}
                    question={question}
                    index={i}
                    value={answers[question.id]}
                    error={errors[question.id]}
                    onChange={(value) => setAnswer(question.id, value)}
                  />
                ))}
              </div>
              <button
                type="submit"
                disabled={submitMutation.isPending}
                className="btn-3d noema-press noema-ripple h-11 w-full text-sm"
              >
                {submitMutation.isPending ? 'Submitting…' : 'Submit'}
              </button>
            </form>
          )}
        </motion.div>
        <p className="mt-6 text-center text-xs text-muted-foreground">
          Powered by Noema AI
        </p>
      </main>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Question field + per-type controls
// ---------------------------------------------------------------------------

function QuestionField({
  question,
  index,
  value,
  error,
  onChange,
}: {
  question: FormQuestion
  index: number
  value: FormAnswerValue | undefined
  error: string | undefined
  onChange: (value: FormAnswerValue) => void
}) {
  return (
    <div id={`q-${question.id}`} className="scroll-mt-6">
      <p id={`q-label-${question.id}`} className="text-sm font-medium text-foreground">
        <span className="noema-count mr-1.5 text-xs text-muted-foreground" aria-hidden="true">
          {index + 1}.
        </span>
        {question.title || 'Untitled question'}
        {question.required && (
          <span className="ml-0.5 text-destructive" aria-label="(required)">
            *
          </span>
        )}
      </p>
      {question.description && (
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
          {question.description}
        </p>
      )}
      <div className="mt-3">
        <QuestionControl question={question} value={value} onChange={onChange} />
      </div>
      {error && (
        <p className="mt-1.5 text-xs text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

function QuestionControl({
  question,
  value,
  onChange,
}: {
  question: FormQuestion
  value: FormAnswerValue | undefined
  onChange: (value: FormAnswerValue) => void
}) {
  switch (question.type) {
    case 'short':
      return (
        <Input
          id={`q-input-${question.id}`}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Your answer"
          aria-labelledby={`q-label-${question.id}`}
          className="noema-field h-10"
        />
      )
    case 'paragraph':
      return (
        <Textarea
          id={`q-input-${question.id}`}
          rows={4}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Your answer"
          aria-labelledby={`q-label-${question.id}`}
          className="noema-field min-h-24"
        />
      )
    case 'multiple':
      return <MultipleControl question={question} value={value} onChange={onChange} />
    case 'checkbox':
      return <CheckboxControl question={question} value={value} onChange={onChange} />
    case 'dropdown':
      return <DropdownControl question={question} value={value} onChange={onChange} />
    case 'rating':
      return <RatingControl question={question} value={value} onChange={onChange} />
    case 'scale':
      return <ScaleControl question={question} value={value} onChange={onChange} />
  }
}

function MultipleControl({
  question,
  value,
  onChange,
}: {
  question: FormQuestion
  value: FormAnswerValue | undefined
  onChange: (value: FormAnswerValue) => void
}) {
  return (
    <div role="radiogroup" aria-labelledby={`q-label-${question.id}`} className="space-y-1">
      {question.options.map((option, i) => {
        const checked = typeof value === 'string' && value === option
        return (
          <label key={i} className="noema-form-opt cursor-pointer">
            <input
              type="radio"
              name={`q-${question.id}`}
              value={option}
              checked={checked}
              onChange={() => onChange(option)}
              className="peer sr-only"
            />
            <span
              className={cn(
                'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors duration-150',
                checked ? 'border-brand-deep' : 'border-muted-foreground/50',
                'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-text'
              )}
              aria-hidden="true"
            >
              {checked && <span className="h-2.5 w-2.5 rounded-full bg-brand-deep" />}
            </span>
            <span className="min-w-0 text-sm text-foreground">{option}</span>
          </label>
        )
      })}
    </div>
  )
}

function CheckboxControl({
  question,
  value,
  onChange,
}: {
  question: FormQuestion
  value: FormAnswerValue | undefined
  onChange: (value: FormAnswerValue) => void
}) {
  const current = Array.isArray(value) ? value : []
  const toggle = (option: string) => {
    onChange(
      current.includes(option) ? current.filter((v) => v !== option) : [...current, option]
    )
  }
  return (
    <div role="group" aria-labelledby={`q-label-${question.id}`} className="space-y-1">
      {question.options.map((option, i) => {
        const checked = current.includes(option)
        return (
          <label key={i} className="noema-form-opt cursor-pointer">
            <input
              type="checkbox"
              checked={checked}
              onChange={() => toggle(option)}
              className="peer sr-only"
            />
            <span
              className={cn(
                'flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border transition-colors duration-150',
                checked ? 'border-brand-deep' : 'border-muted-foreground/50',
                'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-text'
              )}
              aria-hidden="true"
            >
              {checked && <Check className="h-3.5 w-3.5 text-brand-deep" aria-hidden="true" />}
            </span>
            <span className="min-w-0 text-sm text-foreground">{option}</span>
          </label>
        )
      })}
    </div>
  )
}

function DropdownControl({
  question,
  value,
  onChange,
}: {
  question: FormQuestion
  value: FormAnswerValue | undefined
  onChange: (value: FormAnswerValue) => void
}) {
  // Radix Select values must be unique and non-empty — filter + dedupe.
  const items = Array.from(
    new Set(question.options.map((o) => o.trim()).filter((o) => o.length > 0))
  )
  const selected = typeof value === 'string' && items.includes(value) ? value : undefined
  if (items.length === 0) {
    return <p className="text-xs text-muted-foreground">No options available.</p>
  }
  return (
    <Select value={selected} onValueChange={onChange}>
      <SelectTrigger
        id={`q-input-${question.id}`}
        aria-labelledby={`q-label-${question.id}`}
        className="noema-field h-10 w-full sm:max-w-xs"
      >
        <SelectValue placeholder="Choose" />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item} value={item}>
            {item}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function RatingControl({
  question,
  value,
  onChange,
}: {
  question: FormQuestion
  value: FormAnswerValue | undefined
  onChange: (value: FormAnswerValue) => void
}) {
  const max = question.ratingMax ?? DEFAULT_RATING_MAX
  const current = typeof value === 'number' ? value : 0
  const [hover, setHover] = useState(0)
  return (
    <div
      role="radiogroup"
      aria-labelledby={`q-label-${question.id}`}
      className="flex flex-wrap items-center gap-1.5"
      onMouseLeave={() => setHover(0)}
    >
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => {
        const active = n <= (hover || current)
        return (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={current === n}
            aria-label={`${n} of ${max} stars`}
            className="noema-press rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text"
            onClick={() => onChange(current === n ? 0 : n)}
            onPointerEnter={() => setHover(n)}
          >
            <Star
              className={cn(
                'h-7 w-7 transition-colors duration-150',
                active ? 'fill-brand text-brand-deep' : 'text-muted-foreground/50'
              )}
              aria-hidden="true"
            />
          </button>
        )
      })}
      <span className="noema-count ml-1 text-xs text-muted-foreground">
        {current > 0 ? `${current} / ${max}` : `1 – ${max}`}
      </span>
    </div>
  )
}

function ScaleControl({
  question,
  value,
  onChange,
}: {
  question: FormQuestion
  value: FormAnswerValue | undefined
  onChange: (value: FormAnswerValue) => void
}) {
  const max = question.scaleMax ?? DEFAULT_SCALE_MAX
  return (
    <div
      role="radiogroup"
      aria-labelledby={`q-label-${question.id}`}
      className="flex flex-wrap items-center gap-1.5"
    >
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => {
        const selected = value === n
        return (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={String(n)}
            className={cn(
              'noema-count noema-press flex h-9 w-9 items-center justify-center rounded-full border text-sm transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text',
              selected
                ? 'border-brand-deep bg-brand font-semibold text-brand-ink'
                : 'border-border text-foreground hover:border-brand-deep/40'
            )}
            onClick={() => onChange(n)}
          >
            {n}
          </button>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Full-card states
// ---------------------------------------------------------------------------

function SuccessCard({ onReset }: { onReset: () => void }) {
  return (
    <div className="noema-pop flex flex-col items-center gap-5 py-8 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-brand/15">
        <svg viewBox="0 0 24 24" className="h-8 w-8" aria-hidden="true">
          <path
            className="noema-draw stroke-brand-deep"
            d="M5 13l4 4L19 7"
            fill="none"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <div className="space-y-1">
        <p className="text-lg font-semibold text-foreground">Response recorded — thank you.</p>
        <p className="text-sm text-muted-foreground">
          Your answers are on their way to the form owner.
        </p>
      </div>
      <Button variant="outline" onClick={onReset}>
        Submit another response
      </Button>
    </div>
  )
}

function ClosedCard() {
  return (
    <div className="flex flex-col items-center gap-4 py-8 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-muted/50">
        <Inbox className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
      </span>
      <p className="text-base font-semibold text-foreground">
        This form is no longer accepting responses.
      </p>
      <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
        The owner has closed it. Reach out to them if you still need to answer.
      </p>
    </div>
  )
}

function NotFoundCard() {
  return (
    <div className="flex flex-col items-center gap-3 py-8 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-muted/50">
        <CircleAlert className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
      </span>
      <p className="text-lg font-semibold text-foreground">This form doesn&apos;t exist</p>
      <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
        The link may be broken, or the form may have been removed.
      </p>
      <a
        href="#/"
        className="text-sm font-medium text-brand-text underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text"
      >
        Return home
      </a>
    </div>
  )
}

function LoadingCard() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading form">
      <SkeletonBlock className="h-7 w-2/3" />
      <SkeletonBlock className="h-4 w-1/2" />
      <div className="space-y-3 pt-6">
        <SkeletonBlock className="h-4 w-1/3" />
        <SkeletonBlock className="h-10 w-full" />
        <SkeletonBlock className="h-4 w-2/5" />
        <SkeletonBlock className="h-10 w-full" />
        <SkeletonBlock className="h-10 w-3/4" />
      </div>
    </div>
  )
}
