// Form detail — the Google Forms-style builder plus the responses dashboard.
// Questions tab: inline-editable form title/description, question cards with
// per-type editors/previews, reorder, required switch, debounced autosave.
// Responses tab: per-question aggregation bars, averages, quoted text answers
// and an accordion of individual responses.
'use client'

import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { formatDistanceToNow } from 'date-fns'
import { toast } from 'sonner'
import type { LucideIcon } from 'lucide-react'
import {
  AlignLeft,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronDown,
  CircleAlert,
  CircleDot,
  Clock,
  Copy,
  ExternalLink,
  ListChecks,
  Loader2,
  Plus,
  Share2,
  SlidersHorizontal,
  Star,
  Trash2,
  Type,
  Users,
  X,
} from 'lucide-react'

import { useRouter } from '@/app/router'
import { api, ApiError } from '@/lib/noema/client'
import {
  DEFAULT_RATING_MAX,
  DEFAULT_SCALE_MAX,
  isChoiceType,
  makeQuestion,
  newQuestionId,
  type FormDetailData,
  type FormQuestion,
  type FormQuestionType,
  type FormResponseData,
  type FormStatus,
} from '@/lib/noema/forms'
import { cn } from '@/lib/utils'
import { EmptyState, ErrorNote, LoadingRows } from '@/components/noema/shared/states'
import { FadeIn } from '@/components/noema/shared/motion'
import { StatTile } from '@/components/noema/shared/page'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

type DetailTab = 'questions' | 'responses'
// saveState only records outcomes set from async callbacks / handlers — the
// transient "saving" indicator is derived from the dirty flag instead, so no
// setState runs synchronously inside effects.
type SaveState = 'idle' | 'saved' | 'error'

const QUESTION_TYPE_META: { type: FormQuestionType; label: string; icon: LucideIcon }[] = [
  { type: 'short', label: 'Short answer', icon: Type },
  { type: 'paragraph', label: 'Paragraph', icon: AlignLeft },
  { type: 'multiple', label: 'Multiple choice', icon: CircleDot },
  { type: 'checkbox', label: 'Checkboxes', icon: ListChecks },
  { type: 'dropdown', label: 'Dropdown', icon: ChevronDown },
  { type: 'rating', label: 'Rating', icon: Star },
  { type: 'scale', label: 'Linear scale', icon: SlidersHorizontal },
]

const STATUS_HINTS: Record<FormStatus, string> = {
  draft: 'Only you can see this form — the public link shows a closed notice.',
  open: 'Accepting responses via the public link.',
  closed: 'The public link shows a closed notice.',
}

function typeMeta(type: FormQuestionType): { label: string; icon: LucideIcon } {
  return QUESTION_TYPE_META.find((t) => t.type === type) ?? QUESTION_TYPE_META[0]
}

function timeAgo(iso: string): string {
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true })
  } catch {
    return ''
  }
}

function shareUrl(slug: string): string {
  return `${window.location.origin}${window.location.pathname}#/f/${slug}`
}

async function copyShareLink(slug: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(shareUrl(slug))
    toast.success('Link copied')
  } catch {
    toast.error('Could not copy the link')
  }
}

// ---------------------------------------------------------------------------
// View
// ---------------------------------------------------------------------------

export function FormDetailView() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const match = router.path.match(/^\/app\/forms\/([^/?#]+)/)
  const id = match?.[1] ?? null

  const [tab, setTab] = useState<DetailTab>('questions')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [status, setStatus] = useState<FormStatus>('open')
  const [questions, setQuestions] = useState<FormQuestion[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [shareOpen, setShareOpen] = useState(false)
  const [saveState, setSaveState] = useState<SaveState>('idle')

  // Last-saved snapshot — the dirty check compares against it.
  const [baseline, setBaseline] = useState({
    title: '',
    description: '',
    status: 'open' as FormStatus,
    questions: '[]',
  })
  const [loadedId, setLoadedId] = useState<string | null>(null)

  const formQuery = useQuery({
    queryKey: ['noema-form', id],
    queryFn: () => api<{ form: FormDetailData }>(`/api/forms/${id}`),
    enabled: !!id,
  })

  // Responses are fetched only while the Responses tab is visible.
  const responsesQuery = useQuery({
    queryKey: ['noema-form-responses', id],
    queryFn: () => api<{ responses: FormResponseData[] }>(`/api/forms/${id}/responses`),
    enabled: !!id && tab === 'responses',
  })

  // Hydrate the editable state once per form id (adjust-during-render pattern
  // keeps refetches from clobbering in-progress edits).
  const data = formQuery.data?.form
  if (data && data.id !== loadedId) {
    setLoadedId(data.id)
    setTitle(data.title)
    setDescription(data.description)
    setStatus(data.status)
    setQuestions(data.questions)
    setBaseline({
      title: data.title,
      description: data.description,
      status: data.status,
      questions: JSON.stringify(data.questions),
    })
    setSaveState('idle')
  }

  const questionsJson = JSON.stringify(questions)
  const dirty =
    loadedId !== null &&
    (title !== baseline.title ||
      description !== baseline.description ||
      status !== baseline.status ||
      questionsJson !== baseline.questions)
  const canSave = title.trim().length > 0

  const saveNow = async (): Promise<void> => {
    if (!id || !dirty || !canSave) return
    try {
      await api(`/api/forms/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ title: title.trim(), description, status, questions }),
      })
      setBaseline({ title: title.trim(), description, status, questions: questionsJson })
      setSaveState('saved')
      void queryClient.invalidateQueries({ queryKey: ['noema-forms'] })
    } catch (err) {
      setSaveState('error')
      toast.error(err instanceof ApiError ? err.message : 'Could not save the form.')
    }
  }

  // Debounced autosave — 900ms after the last keystroke.
  useEffect(() => {
    if (loadedId === null || !dirty || !canSave) return
    const timer = window.setTimeout(() => {
      void saveNow()
    }, 900)
    return () => window.clearTimeout(timer)
  }, [loadedId, dirty, canSave, title, description, status, questionsJson])

  // Latest state for the unmount flush and the beforeunload guard.
  const latestRef = useRef({
    id,
    dirty: false,
    canSave: false,
    title: '',
    description: '',
    status: 'open' as FormStatus,
    questions: [] as FormQuestion[],
  })
  useEffect(() => {
    latestRef.current = { id, dirty, canSave, title, description, status, questions }
  })

  // Dirty-state guard: warn on tab close / reload, flush on in-app navigation.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (latestRef.current.dirty) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [])

  useEffect(() => {
    return () => {
      const s = latestRef.current
      if (s.id && s.dirty && s.canSave) {
        void api(`/api/forms/${s.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title: s.title.trim(),
            description: s.description,
            status: s.status,
            questions: s.questions,
          }),
        })
          .then(() => queryClient.invalidateQueries({ queryKey: ['noema-forms'] }))
          .catch(() => undefined)
      }
    }
  }, [])

  // ----- question operations ----------------------------------------------

  const replaceQuestion = (index: number, next: FormQuestion) => {
    setQuestions((prev) => prev.map((q, i) => (i === index ? next : q)))
  }

  const changeQuestionType = (index: number, type: FormQuestionType) => {
    setQuestions((prev) =>
      prev.map((q, i) => {
        if (i !== index) return q
        const next: FormQuestion = { ...q, type }
        if (isChoiceType(type) && q.options.length === 0) {
          next.options = ['Option 1', 'Option 2']
        }
        if (!isChoiceType(type)) next.options = []
        if (type === 'rating') next.ratingMax = q.ratingMax ?? DEFAULT_RATING_MAX
        if (type === 'scale') next.scaleMax = q.scaleMax ?? DEFAULT_SCALE_MAX
        return next
      })
    )
  }

  const addQuestion = () => {
    const question = makeQuestion('multiple')
    setQuestions((prev) => [...prev, question])
    setActiveId(question.id)
  }

  const duplicateQuestion = (index: number) => {
    const source = questions[index]
    if (!source) return
    const copy: FormQuestion = { ...source, id: newQuestionId() }
    setQuestions((prev) => [...prev.slice(0, index + 1), copy, ...prev.slice(index + 1)])
    setActiveId(copy.id)
  }

  const deleteQuestion = (index: number) => {
    const victim = questions[index]
    setQuestions((prev) => prev.filter((_, i) => i !== index))
    if (victim && activeId === victim.id) setActiveId(null)
  }

  const moveQuestion = (index: number, dir: -1 | 1) => {
    setQuestions((prev) => {
      const target = index + dir
      if (target < 0 || target >= prev.length) return prev
      const next = [...prev]
      const [item] = next.splice(index, 1)
      next.splice(target, 0, item)
      return next
    })
  }

  // ----- render ------------------------------------------------------------

  if (!id) {
    return (
      <div className="flex flex-col items-center gap-3 py-16 text-center">
        <p className="noema-label">Forms</p>
        <p className="text-sm text-muted-foreground">This form doesn&apos;t exist.</p>
        <Button variant="outline" size="sm" onClick={() => router.go('/app/forms')}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All forms
        </Button>
      </div>
    )
  }

  if (formQuery.isLoading) {
    return <LoadingRows rows={5} />
  }

  if (formQuery.isError || !data) {
    return (
      <div className="space-y-4">
        <ErrorNote
          message="Could not load this form."
          onRetry={() => void formQuery.refetch()}
        />
        <Button variant="outline" size="sm" onClick={() => router.go('/app/forms')}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All forms
        </Button>
      </div>
    )
  }

  const responseCount =
    tab === 'responses' ? responsesQuery.data?.responses.length ?? data.responseCount : data.responseCount

  return (
    <div className="space-y-5">
      {/* Topbar: back, tabs, autosave state */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" className="-ml-2" onClick={() => router.go('/app/forms')}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> All forms
        </Button>
        <SaveIndicator state={saveState} dirty={dirty} canSave={canSave} onRetry={() => void saveNow()} />
      </div>

      <div className="noema-tabbar">
        <button
          type="button"
          className="noema-tab"
          data-active={tab === 'questions'}
          onClick={() => setTab('questions')}
        >
          <ListChecks className="h-4 w-4" aria-hidden="true" />
          Questions
        </button>
        <button
          type="button"
          className="noema-tab"
          data-active={tab === 'responses'}
          onClick={() => setTab('responses')}
        >
          <Users className="h-4 w-4" aria-hidden="true" />
          Responses
          <span className="noema-tab-count">{responseCount}</span>
        </button>
      </div>

      {tab === 'questions' ? (
        <FadeIn className="grid items-start gap-6 lg:grid-cols-[minmax(0,42rem)_16rem]">
          {/* Side panel: status + share (inline bar on mobile) */}
          <FormToolbar
            status={status}
            onStatusChange={setStatus}
            slug={data.slug}
            onShare={() => setShareOpen(true)}
          />

          {/* Builder column */}
          <div className="min-w-0 space-y-4">
            <div className="noema-form-q space-y-2.5 p-5">
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Untitled form"
                aria-label="Form title"
                className="noema-inline-edit h-auto border-0 bg-transparent px-0 py-1 text-2xl font-semibold tracking-[-0.02em] focus-visible:ring-0"
              />
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Form description"
                aria-label="Form description"
                className="noema-inline-edit h-auto border-0 bg-transparent px-0 py-0.5 text-sm font-normal text-muted-foreground focus-visible:ring-0"
              />
            </div>

            {questions.map((question, index) => (
              <QuestionCard
                key={question.id}
                question={question}
                index={index}
                total={questions.length}
                active={activeId === question.id}
                onActivate={() => setActiveId(question.id)}
                onChange={(next) => replaceQuestion(index, next)}
                onTypeChange={(type) => changeQuestionType(index, type)}
                onDelete={() => deleteQuestion(index)}
                onDuplicate={() => duplicateQuestion(index)}
                onMove={(dir) => moveQuestion(index, dir)}
              />
            ))}

            <button
              type="button"
              className="noema-quickadd w-full text-sm"
              onClick={addQuestion}
              aria-label="Add question"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add question
            </button>
          </div>
        </FadeIn>
      ) : (
        <ResponsesTab
          questions={questions}
          responses={responsesQuery}
          onShare={() => setShareOpen(true)}
        />
      )}

      <ShareDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        title={title || 'Untitled form'}
        slug={data.slug}
        status={status}
      />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Builder pieces
// ---------------------------------------------------------------------------

function SaveIndicator({
  state,
  dirty,
  canSave,
  onRetry,
}: {
  state: SaveState
  dirty: boolean
  canSave: boolean
  onRetry: () => void
}) {
  if (dirty && !canSave) {
    return (
      <span className="flex items-center gap-1.5 text-xs text-warning" aria-live="polite">
        <CircleAlert className="h-3.5 w-3.5" aria-hidden="true" /> Add a title to save
      </span>
    )
  }
  if (dirty && canSave && state === 'error') {
    return (
      <button
        type="button"
        className="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs text-destructive transition-colors hover:bg-destructive/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text"
        onClick={onRetry}
        aria-live="polite"
      >
        <CircleAlert className="h-3.5 w-3.5" aria-hidden="true" /> Save failed — retry
      </button>
    )
  }
  if (dirty) {
    return (
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Saving…
      </span>
    )
  }
  if (state === 'saved') {
    return (
      <span className="flex items-center gap-1.5 text-xs text-brand-text" aria-live="polite">
        <Check className="h-3.5 w-3.5" aria-hidden="true" /> Saved
      </span>
    )
  }
  return null
}

function FormToolbar({
  status,
  onStatusChange,
  slug,
  onShare,
}: {
  status: FormStatus
  onStatusChange: (status: FormStatus) => void
  slug: string
  onShare: () => void
}) {
  return (
    <>
      {/* Mobile: a compact inline bar above the builder column */}
      <div className="noema-panel order-first flex flex-wrap items-center gap-2 p-3 lg:order-none lg:hidden">
        <FormStatusSelect status={status} onChange={onStatusChange} compact />
        <Button variant="outline" size="sm" className="noema-press" onClick={onShare}>
          <Share2 className="h-4 w-4" aria-hidden="true" /> Share
        </Button>
        <Button variant="ghost" size="sm" className="noema-press" onClick={() => window.open(shareUrl(slug), '_blank', 'noopener')}>
          <ExternalLink className="h-4 w-4" aria-hidden="true" /> View
        </Button>
      </div>

      {/* Desktop: sticky side panel */}
      <aside className="hidden lg:block">
        <div className="noema-panel sticky top-6 space-y-5 p-5">
          <div className="space-y-2">
            <p className="noema-label">Status</p>
            <FormStatusSelect status={status} onChange={onStatusChange} />
            <p className="text-xs leading-relaxed text-muted-foreground">{STATUS_HINTS[status]}</p>
          </div>
          <div className="space-y-2">
            <p className="noema-label">Share</p>
            <Button variant="outline" className="noema-press w-full" onClick={onShare}>
              <Share2 className="h-4 w-4" aria-hidden="true" /> Share form
            </Button>
            <p className="noema-count truncate text-xs text-muted-foreground">{`#/f/${slug}`}</p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="noema-press w-full justify-start"
            onClick={() => window.open(shareUrl(slug), '_blank', 'noopener')}
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" /> View public form
          </Button>
        </div>
      </aside>
    </>
  )
}

function FormStatusSelect({
  status,
  onChange,
  compact = false,
}: {
  status: FormStatus
  onChange: (status: FormStatus) => void
  compact?: boolean
}) {
  return (
    <Select value={status} onValueChange={(v) => onChange(v as FormStatus)}>
      <SelectTrigger
        aria-label="Form status"
        className={cn('noema-field', compact ? 'h-8 w-auto text-xs' : 'w-full')}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="draft">Draft</SelectItem>
        <SelectItem value="open">Open</SelectItem>
        <SelectItem value="closed">Closed</SelectItem>
      </SelectContent>
    </Select>
  )
}

function ShareDialog({
  open,
  onOpenChange,
  title,
  slug,
  status,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  slug: string
  status: FormStatus
}) {
  const url = open ? shareUrl(slug) : ''
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Share &ldquo;{title}&rdquo;</DialogTitle>
          <DialogDescription>Anyone with this link can respond while the form is open.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Input
              readOnly
              value={url}
              aria-label="Public form link"
              className="noema-field h-9 text-xs"
              onFocus={(e) => e.currentTarget.select()}
            />
            <Button
              variant="outline"
              size="icon"
              className="h-9 w-9 shrink-0"
              aria-label="Copy link"
              onClick={() => void copyShareLink(slug)}
            >
              <Copy className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
          {status === 'draft' && (
            <p className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
              <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              This form is still a draft — set it to Open to start accepting responses.
            </p>
          )}
          <Button
            className="w-full"
            onClick={() => window.open(url, '_blank', 'noopener')}
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" /> Open public form
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function IconBtn({
  icon: Icon,
  label,
  onClick,
  disabled,
  destructive,
}: {
  icon: LucideIcon
  label: string
  onClick: () => void
  disabled?: boolean
  destructive?: boolean
}) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className={cn(
        'noema-press h-7 w-7 text-muted-foreground',
        destructive && 'text-destructive hover:text-destructive'
      )}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
    </Button>
  )
}

function QuestionCard({
  question,
  index,
  total,
  active,
  onActivate,
  onChange,
  onTypeChange,
  onDelete,
  onDuplicate,
  onMove,
}: {
  question: FormQuestion
  index: number
  total: number
  active: boolean
  onActivate: () => void
  onChange: (next: FormQuestion) => void
  onTypeChange: (type: FormQuestionType) => void
  onDelete: () => void
  onDuplicate: () => void
  onMove: (dir: -1 | 1) => void
}) {
  const meta = typeMeta(question.type)
  const TypeIcon = meta.icon
  return (
    <div className="noema-form-q" data-active={active} onClick={onActivate}>
      {/* Card header: reorder + type selector */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <span className="noema-count px-1 text-[11px] text-muted-foreground" aria-hidden="true">
            Q{index + 1}
          </span>
          <IconBtn icon={ArrowUp} label="Move question up" disabled={index === 0} onClick={() => onMove(-1)} />
          <IconBtn icon={ArrowDown} label="Move question down" disabled={index === total - 1} onClick={() => onMove(1)} />
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 gap-1.5 px-2 text-xs text-muted-foreground"
              aria-label={`Question type: ${meta.label}`}
            >
              <TypeIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{meta.label}</span>
              <ChevronDown className="h-3 w-3 opacity-60" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            {QUESTION_TYPE_META.map((t) => {
              const Icon = t.icon
              return (
                <DropdownMenuItem key={t.type} onClick={() => onTypeChange(t.type)}>
                  <Icon className="h-4 w-4" aria-hidden="true" /> {t.label}
                </DropdownMenuItem>
              )
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Title + optional description */}
      <Input
        value={question.title}
        onChange={(e) => onChange({ ...question, title: e.target.value })}
        placeholder="Question title"
        aria-label={`Question ${index + 1} title`}
        className="mt-3 h-auto border-0 bg-transparent px-0 py-1 text-[15px] font-medium focus-visible:ring-0"
      />
      <Input
        value={question.description ?? ''}
        onChange={(e) => onChange({ ...question, description: e.target.value })}
        placeholder="Description (optional)"
        aria-label={`Question ${index + 1} description`}
        className="h-auto border-0 bg-transparent px-0 py-1 text-xs font-normal text-muted-foreground focus-visible:ring-0"
      />

      {/* Per-type editor / preview */}
      <div className="mt-3">
        <QuestionEditor question={question} onChange={onChange} />
      </div>

      {/* Footer: required + duplicate + delete */}
      <div className="mt-4 flex items-center justify-between gap-2 border-t border-border/70 pt-3">
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          <Switch
            checked={question.required}
            onCheckedChange={(checked) => onChange({ ...question, required: checked })}
            className="data-[state=checked]:bg-brand"
            aria-label={`Question ${index + 1} required`}
          />
          Required
        </span>
        <div className="flex items-center gap-1">
          <IconBtn icon={Copy} label="Duplicate question" onClick={onDuplicate} />
          <IconBtn icon={Trash2} label="Delete question" destructive onClick={onDelete} />
        </div>
      </div>
    </div>
  )
}

function QuestionEditor({
  question,
  onChange,
}: {
  question: FormQuestion
  onChange: (next: FormQuestion) => void
}) {
  switch (question.type) {
    case 'short':
      return (
        <Input
          readOnly
          tabIndex={-1}
          placeholder="Short answer"
          aria-label="Short answer preview"
          className="noema-field pointer-events-none opacity-70"
        />
      )
    case 'paragraph':
      return (
        <div className="pointer-events-none opacity-70">
          <TextareaPreview />
        </div>
      )
    case 'multiple':
      return <OptionRows question={question} onChange={onChange} marker="radio" />
    case 'checkbox':
      return <OptionRows question={question} onChange={onChange} marker="checkbox" />
    case 'dropdown':
      return (
        <div className="space-y-3">
          <OptionRows question={question} onChange={onChange} marker="chevron" />
          <div
            className="noema-field flex h-9 w-full items-center justify-between rounded-md border border-input px-3 text-sm text-muted-foreground sm:max-w-[16rem]"
            aria-hidden="true"
          >
            <span className="truncate">{question.options[0] ?? 'Choose'}</span>
            <ChevronDown className="h-4 w-4 shrink-0 opacity-60" aria-hidden="true" />
          </div>
        </div>
      )
    case 'rating':
      return <RatingEditor question={question} onChange={onChange} />
    case 'scale':
      return <ScaleEditor question={question} onChange={onChange} />
  }
}

function TextareaPreview() {
  return (
    <textarea
      readOnly
      tabIndex={-1}
      rows={2}
      placeholder="Long answer"
      aria-label="Paragraph preview"
      className="noema-field w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm text-muted-foreground outline-none"
    />
  )
}

function OptionRows({
  question,
  onChange,
  marker,
}: {
  question: FormQuestion
  onChange: (next: FormQuestion) => void
  marker: 'radio' | 'checkbox' | 'chevron'
}) {
  return (
    <div className="space-y-1.5">
      {question.options.map((option, i) => (
        <div key={i} className="noema-form-opt">
          <OptionMarker kind={marker} />
          <Input
            value={option}
            placeholder={`Option ${i + 1}`}
            aria-label={`Option ${i + 1}`}
            className="h-8 min-w-0 flex-1 border-0 bg-transparent px-0 text-sm focus-visible:ring-0"
            onChange={(e) =>
              onChange({
                ...question,
                options: question.options.map((o, j) => (j === i ? e.target.value : o)),
              })
            }
          />
          {question.options.length > 1 && (
            <IconBtn
              icon={X}
              label={`Remove option ${i + 1}`}
              onClick={() => onChange({ ...question, options: question.options.filter((_, j) => j !== i) })}
            />
          )}
        </div>
      ))}
      <button
        type="button"
        className="noema-form-opt w-full text-left text-xs text-muted-foreground transition-colors hover:text-brand-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text"
        onClick={() =>
          onChange({ ...question, options: [...question.options, `Option ${question.options.length + 1}`] })
        }
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        Add option
      </button>
    </div>
  )
}

function OptionMarker({ kind }: { kind: 'radio' | 'checkbox' | 'chevron' }) {
  if (kind === 'radio') {
    return <span className="h-4 w-4 shrink-0 rounded-full border border-muted-foreground/60" aria-hidden="true" />
  }
  if (kind === 'checkbox') {
    return <span className="h-4 w-4 shrink-0 rounded-[4px] border border-muted-foreground/60" aria-hidden="true" />
  }
  return <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground/60" aria-hidden="true" />
}

function RatingEditor({
  question,
  onChange,
}: {
  question: FormQuestion
  onChange: (next: FormQuestion) => void
}) {
  const max = question.ratingMax ?? DEFAULT_RATING_MAX
  const [preview, setPreview] = useState(0)
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Rating preview">
        {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
          <button
            key={n}
            type="button"
            className="noema-press rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text"
            aria-label={`${n} of ${max} stars`}
            onClick={() => setPreview(preview === n ? 0 : n)}
          >
            <Star
              className={cn(
                'h-6 w-6 transition-colors duration-150',
                n <= preview ? 'fill-brand text-brand-deep' : 'text-muted-foreground/60'
              )}
              aria-hidden="true"
            />
          </button>
        ))}
        <span className="noema-count ml-1 text-xs text-muted-foreground">
          {preview > 0 ? `${preview} / ${max}` : `1 – ${max}`}
        </span>
      </div>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span>Maximum</span>
        <Select
          value={String(max)}
          onValueChange={(v) => {
            onChange({ ...question, ratingMax: Number(v) })
            setPreview(0)
          }}
        >
          <SelectTrigger className="noema-field h-7 w-[4.5rem] text-xs" aria-label="Maximum stars">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {[3, 4, 5, 7, 10].map((n) => (
              <SelectItem key={n} value={String(n)}>
                {n}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span>stars</span>
      </div>
    </div>
  )
}

function ScaleEditor({
  question,
  onChange,
}: {
  question: FormQuestion
  onChange: (next: FormQuestion) => void
}) {
  const max = question.scaleMax ?? DEFAULT_SCALE_MAX
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5" aria-label="Scale preview">
        {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
          <span
            key={n}
            className="noema-count flex h-7 w-7 items-center justify-center rounded-full border border-border text-xs text-muted-foreground"
            aria-hidden="true"
          >
            {n}
          </span>
        ))}
      </div>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span>Scale ends at</span>
        <Select
          value={String(max)}
          onValueChange={(v) => onChange({ ...question, scaleMax: Number(v) })}
        >
          <SelectTrigger className="noema-field h-7 w-[4.5rem] text-xs" aria-label="Maximum scale value">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {[3, 4, 5, 7, 10].map((n) => (
              <SelectItem key={n} value={String(n)}>
                {n}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Responses dashboard
// ---------------------------------------------------------------------------

function ResponsesTab({
  questions,
  responses,
  onShare,
}: {
  questions: FormQuestion[]
  responses: UseQueryResult<{ responses: FormResponseData[] }>
  onShare: () => void
}) {
  if (responses.isLoading) {
    return <LoadingRows rows={5} />
  }
  if (responses.isError) {
    return (
      <ErrorNote
        message="Could not load responses."
        onRetry={() => void responses.refetch()}
      />
    )
  }

  const list = responses.data?.responses ?? []
  if (list.length === 0) {
    return (
      <EmptyState
        icon={Users}
        title="No responses yet"
        description="Share the link and answers will land here — you'll see live summaries per question."
        action={{ label: 'Share form', onClick: onShare }}
      />
    )
  }

  const last = list[0]
  const answeredTotal = list.length

  return (
    <FadeIn className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatTile label="Total responses" value={answeredTotal} icon={<Users className="h-4 w-4" aria-hidden="true" />} />
        <StatTile label="Questions" value={questions.length} icon={<ListChecks className="h-4 w-4" aria-hidden="true" />} />
        <StatTile
          label="Last response"
          value={timeAgo(last.submittedAt)}
          icon={<Clock className="h-4 w-4" aria-hidden="true" />}
          hint={`${answeredTotal} ${answeredTotal === 1 ? 'response' : 'responses'} collected`}
        />
      </div>

      <div className="space-y-4">
        {questions.map((question, i) => (
          <QuestionSummary key={question.id} question={question} index={i} responses={list} />
        ))}
      </div>

      <IndividualResponses questions={questions} responses={list} />
    </FadeIn>
  )
}

function QuestionSummary({
  question,
  index,
  responses,
}: {
  question: FormQuestion
  index: number
  responses: FormResponseData[]
}) {
  const meta = typeMeta(question.type)
  const answered = responses.filter((r) => r.answers.some((a) => a.questionId === question.id)).length
  const skipped = responses.length - answered

  return (
    <div className="noema-panel p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 text-sm font-medium text-foreground">
          <span className="noema-count mr-2 text-[11px] text-muted-foreground" aria-hidden="true">
            Q{index + 1}
          </span>
          {question.title || 'Untitled question'}
        </p>
        <span className="noema-chip shrink-0">{meta.label}</span>
      </div>

      <QuestionSummaryBody question={question} responses={responses} />

      {skipped > 0 && (
        <p className="mt-3 text-[11px] text-muted-foreground">
          <span className="noema-count">{skipped}</span>{' '}
          {skipped === 1 ? 'response skipped' : 'responses skipped'} this question
        </p>
      )}
    </div>
  )
}

function QuestionSummaryBody({
  question,
  responses,
}: {
  question: FormQuestion
  responses: FormResponseData[]
}) {
  if (question.type === 'multiple' || question.type === 'dropdown' || question.type === 'checkbox') {
    return <ChoiceBars question={question} responses={responses} />
  }
  if (question.type === 'rating' || question.type === 'scale') {
    return <NumericSummary question={question} responses={responses} />
  }
  return <TextSummary question={question} responses={responses} />
}

function ChoiceBars({
  question,
  responses,
}: {
  question: FormQuestion
  responses: FormResponseData[]
}) {
  const counts = new Map<string, number>()
  for (const option of question.options) counts.set(option, 0)
  let other = 0
  for (const r of responses) {
    for (const a of r.answers) {
      if (a.questionId !== question.id) continue
      const values = Array.isArray(a.value) ? a.value : [a.value]
      for (const v of values) {
        if (typeof v !== 'string') continue
        if (counts.has(v)) counts.set(v, (counts.get(v) ?? 0) + 1)
        else other++
      }
    }
  }
  const rows = [
    ...question.options.map((label) => ({ label, count: counts.get(label) ?? 0 })),
    ...(other > 0 ? [{ label: 'Other', count: other }] : []),
  ]
  const total = Math.max(responses.length, 1)

  return (
    <div className="mt-4 space-y-3">
      {rows.map(({ label, count }, i) => {
        const pct = Math.round((count / total) * 100)
        return (
          <div key={`${label}-${i}`}>
            <div className="flex items-baseline justify-between gap-3 text-xs">
              <span className="min-w-0 truncate text-foreground">{label}</span>
              <span className="noema-count shrink-0 text-muted-foreground">
                {count} · {pct}%
              </span>
            </div>
            <div className="noema-progress mt-1.5">
              <div className="noema-progress-bar" style={{ width: `${pct}%` }} aria-hidden="true" />
            </div>
          </div>
        )
      })}
    </div>
  )
}

function NumericSummary({
  question,
  responses,
}: {
  question: FormQuestion
  responses: FormResponseData[]
}) {
  const max =
    question.type === 'rating'
      ? question.ratingMax ?? DEFAULT_RATING_MAX
      : question.scaleMax ?? DEFAULT_SCALE_MAX
  const values: number[] = []
  for (const r of responses) {
    for (const a of r.answers) {
      if (a.questionId === question.id && typeof a.value === 'number') values.push(a.value)
    }
  }
  const distribution = Array.from({ length: max }, (_, i) => values.filter((v) => v === i + 1).length)
  const average = values.length ? values.reduce((s, v) => s + v, 0) / values.length : null
  const total = Math.max(values.length, 1)
  const unit = question.type === 'rating' ? (max === 1 ? 'star' : 'stars') : 'points'

  return (
    <div className="mt-4 space-y-3">
      <div className="flex items-baseline gap-2">
        <p className="noema-count text-xl font-semibold tracking-[-0.02em] text-foreground">
          {average !== null ? average.toFixed(1) : '—'}
        </p>
        <p className="text-xs text-muted-foreground">
          average · 1 to {max} {unit}
        </p>
      </div>
      {distribution.map((count, i) => {
        const pct = Math.round((count / total) * 100)
        return (
          <div key={i}>
            <div className="flex items-baseline justify-between gap-3 text-xs">
              <span className="noema-count text-muted-foreground">
                {i + 1} {question.type === 'rating' ? (i === 0 ? 'star' : 'stars') : ''}
              </span>
              <span className="noema-count text-muted-foreground">
                {count} · {pct}%
              </span>
            </div>
            <div className="noema-progress mt-1.5">
              <div className="noema-progress-bar" style={{ width: `${pct}%` }} aria-hidden="true" />
            </div>
          </div>
        )
      })}
    </div>
  )
}

function TextSummary({
  question,
  responses,
}: {
  question: FormQuestion
  responses: FormResponseData[]
}) {
  const answers: string[] = []
  for (const r of responses) {
    for (const a of r.answers) {
      if (a.questionId === question.id && typeof a.value === 'string' && a.value.trim()) {
        answers.push(a.value)
      }
    }
  }
  if (answers.length === 0) {
    return <p className="mt-4 text-xs text-muted-foreground">No text answers yet.</p>
  }
  return (
    <div className="noema-scroll mt-4 max-h-96 space-y-2 overflow-y-auto pr-1.5">
      {answers.map((answer, i) => (
        <blockquote
          key={i}
          className="noema-inset rounded-lg p-3 text-sm leading-relaxed text-foreground"
        >
          &ldquo;{answer}&rdquo;
        </blockquote>
      ))}
    </div>
  )
}

function IndividualResponses({
  questions,
  responses,
}: {
  questions: FormQuestion[]
  responses: FormResponseData[]
}) {
  if (responses.length === 0) return null
  return (
    <div className="noema-panel overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-4">
        <p className="noema-label">Individual responses</p>
        <p className="noema-count text-xs text-muted-foreground">{responses.length} total</p>
      </div>
      <Accordion type="multiple" className="px-5 pb-3">
        {responses.map((r, i) => (
          <AccordionItem key={r.id} value={r.id} className="border-border/70">
            <AccordionTrigger className="hover:no-underline">
              <span className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <span className="noema-count text-sm font-medium text-foreground">
                  Response {responses.length - i}
                </span>
                <span className="noema-count text-xs font-normal text-muted-foreground">
                  {timeAgo(r.submittedAt)}
                </span>
              </span>
            </AccordionTrigger>
            <AccordionContent className="space-y-2.5">
              {questions.map((q) => {
                const answer = r.answers.find((a) => a.questionId === q.id)
                return (
                  <div key={q.id} className="grid gap-0.5 sm:grid-cols-[10rem_1fr] sm:gap-3">
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {q.title || 'Untitled question'}
                    </p>
                    <p className="min-w-0 text-sm text-foreground">
                      {formatAnswer(answer?.value)}
                    </p>
                  </div>
                )
              })}
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </div>
  )
}

function formatAnswer(value: string | string[] | number | undefined): string {
  if (value === undefined) return '—'
  if (Array.isArray(value)) return value.length > 0 ? value.join(', ') : '—'
  return String(value)
}
