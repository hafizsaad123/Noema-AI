// Tasks — the execution layer of Noema AI.
// Three views (List / Board / Calendar), a quick-add composer, inline editing,
// multi-select bulk actions, kanban drag & drop, a detail drawer, and AI
// extraction from raw text. ClickUp-grade interactions on the Ink & Gold system.
'use client'

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react'
import { useRouter } from '@/app/router'
import { useSessionStore } from '@/app/session-store'
import { api, jsonBody } from '@/lib/noema/client'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { motion } from 'framer-motion'
import {
  AssigneeBadge,
  DueDateChip,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TASK_STATUS_MAP,
  TaskPriorityChip,
  TaskPrioritySelect,
  TaskStatusChip,
  TaskStatusSelect,
  type TaskCounts,
  type TaskData,
  type TaskPriorityMeta,
  type TaskStatusMeta,
} from '@/components/noema/shared/task-ui'
import { EmptyState, ErrorNote, LoadingRows } from '@/components/noema/shared/states'
import { FadeIn, SPRING, Stagger, StaggerItem } from '@/components/noema/shared/motion'
import { PageHeader, StatTile } from '@/components/noema/shared/page'
import type { ProjectSummary } from '@/components/noema/shared/types'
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
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'
import { formatDistanceToNow } from 'date-fns'
import {
  Calendar,
  CalendarDays,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Columns3,
  Copy,
  Flame,
  LayoutList,
  ListTodo,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SearchX,
  Sparkles,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react'
import { cn } from '@/lib/utils'

// ---------------------------------------------------------------------------
// Types & constants
// ---------------------------------------------------------------------------

type StatusKey = TaskStatusMeta['key']
type PriorityKey = TaskPriorityMeta['key']
type ViewMode = 'list' | 'board' | 'calendar'

interface TasksResponse {
  tasks: TaskData[]
  counts: TaskCounts
}

interface TeamMember {
  id: string
  userId: string
  name: string | null
  email: string
  role: string
  avatarColor: string
  isYou: boolean
}

interface TaskPatch {
  title?: string
  description?: string | null
  status?: StatusKey
  priority?: PriorityKey
  dueDate?: string | null
  assigneeId?: string | null
  projectId?: string | null
  order?: number
}

interface ReorderUpdate {
  id: string
  status?: StatusKey
  order?: number
}

interface CreateTaskInput {
  title: string
  status?: StatusKey
  priority?: PriorityKey
  dueDate?: string | null
  assigneeId?: string | null
  projectId?: string | null
  description?: string | null
}

const STATUS_KEYS: StatusKey[] = TASK_STATUSES.map((s) => s.key)
const VIEW_STORAGE_KEY = 'noema-tasks-view'
const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
const PRIORITY_CYCLE: PriorityKey[] = ['normal', 'urgent', 'high', 'low']
const QUICK_DUE_OPTIONS = [
  { label: 'Today', days: 0 },
  { label: 'Tomorrow', days: 1 },
  { label: 'Next week', days: 7 },
] as const

/** Priority dot colors for calendar pills — semantic tones only. */
const PRIORITY_DOT_CLASS: Record<string, string> = {
  urgent: 'bg-destructive',
  high: 'bg-warning',
  normal: 'bg-muted-foreground/60',
  low: 'bg-muted-foreground/35',
}

const VIEW_TABS = [
  { key: 'list', label: 'List', icon: LayoutList },
  { key: 'board', label: 'Board', icon: Columns3 },
  { key: 'calendar', label: 'Calendar', icon: Calendar },
] as const

// ---------------------------------------------------------------------------
// Date helpers (local-timezone safe)
// ---------------------------------------------------------------------------

/** yyyy-mm-dd for a Date, in local time. */
function localIsoDate(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** Value for an <input type="date"> from a task dueDate ('' when unset). */
function dueDateToInput(dueDate: string | null): string {
  if (!dueDate) return ''
  const d = new Date(dueDate)
  return Number.isNaN(d.getTime()) ? '' : localIsoDate(d)
}

/** Local noon on the picked day — avoids timezone shifts landing on the wrong date. */
function inputToDate(value: string): string {
  return `${value}T12:00:00`
}

/** 42-day month grid (6 weeks) starting on Sunday. */
function monthGrid(view: Date): Date[] {
  const first = new Date(view.getFullYear(), view.getMonth(), 1)
  const start = new Date(first.getFullYear(), first.getMonth(), 1 - first.getDay())
  return Array.from(
    { length: 42 },
    (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
  )
}

function timeAgo(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return formatDistanceToNow(d, { addSuffix: true })
}

function formatDueShort(value: string): string {
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return 'Due'
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

/** Sort: manual order first, then newest created. */
function byOrderThenCreated(a: TaskData, b: TaskData): number {
  if (a.order !== b.order) return a.order - b.order
  return a.createdAt < b.createdAt ? 1 : -1
}

// ---------------------------------------------------------------------------
// QuickAdd — inline composer (list header, board columns, calendar cells)
// ---------------------------------------------------------------------------

function QuickAdd({
  status = 'todo',
  presetDueDate = null,
  placeholder = 'Add a task…',
  ariaLabel = 'Quick add task',
  inputRef,
  autoFocus = false,
  closeOnBlurEmpty = false,
  onClose,
  onCreate,
}: {
  status?: StatusKey
  presetDueDate?: string | null
  placeholder?: string
  ariaLabel?: string
  inputRef?: RefObject<HTMLInputElement | null>
  autoFocus?: boolean
  closeOnBlurEmpty?: boolean
  onClose?: () => void
  onCreate: (input: CreateTaskInput) => Promise<boolean>
}) {
  const localRef = useRef<HTMLInputElement>(null)
  const ref = inputRef ?? localRef
  const [title, setTitle] = useState('')
  const [active, setActive] = useState(false)
  const [dueIndex, setDueIndex] = useState(-1) // -1 = none, then Today/Tomorrow/Next week
  const [priority, setPriority] = useState<PriorityKey>('normal')
  const [creating, setCreating] = useState(false)

  const dueDate = useMemo<string | null>(() => {
    if (dueIndex >= 0) {
      const d = new Date()
      d.setDate(d.getDate() + QUICK_DUE_OPTIONS[dueIndex].days)
      return inputToDate(localIsoDate(d))
    }
    return presetDueDate ? inputToDate(presetDueDate) : null
  }, [dueIndex, presetDueDate])

  const dueLabel =
    dueIndex >= 0
      ? QUICK_DUE_OPTIONS[dueIndex].label
      : presetDueDate
        ? formatDueShort(inputToDate(presetDueDate))
        : null

  const submit = async () => {
    const trimmed = title.trim()
    if (!trimmed || creating) return
    setCreating(true)
    const ok = await onCreate({ title: trimmed, status, priority, dueDate })
    setCreating(false)
    if (ok) setTitle('')
    ref.current?.focus()
  }

  const cycleDue = () =>
    setDueIndex((i) => (i + 1 >= QUICK_DUE_OPTIONS.length ? -1 : i + 1))
  const cyclePriority = () =>
    setPriority((p) => PRIORITY_CYCLE[(PRIORITY_CYCLE.indexOf(p) + 1) % PRIORITY_CYCLE.length])

  return (
    <form
      className="noema-quickadd"
      data-active={active || title.trim() !== ''}
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
      <input
        ref={ref}
        value={title}
        autoFocus={autoFocus}
        onChange={(e) => setTitle(e.target.value)}
        onFocus={() => setActive(true)}
        onBlur={() => {
          setActive(false)
          if (closeOnBlurEmpty && !title.trim()) onClose?.()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            ref.current?.blur()
            onClose?.()
          }
        }}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="h-6 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
      />
      <button
        type="button"
        onClick={cycleDue}
        aria-label={dueLabel ? `Due ${dueLabel} — click to change` : 'Set due date'}
        className="flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-full px-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
        {dueLabel && <span className="noema-count hidden sm:inline">{dueLabel}</span>}
      </button>
      <button
        type="button"
        onClick={cyclePriority}
        aria-label={`Priority: ${TASK_PRIORITIES.find((p) => p.key === priority)?.label ?? 'Normal'} — click to change`}
        className="shrink-0 cursor-pointer"
      >
        <TaskPriorityChip priority={priority} showLabel={priority !== 'normal'} size="xs" />
      </button>
    </form>
  )
}

// ---------------------------------------------------------------------------
// List row
// ---------------------------------------------------------------------------

function TaskRow({
  task,
  selected,
  selectionActive,
  onToggleSelected,
  onOpen,
  onToggleDone,
  onUpdate,
  onDuplicate,
  onDelete,
}: {
  task: TaskData
  selected: boolean
  selectionActive: boolean
  onToggleSelected: (id: string) => void
  onOpen: (id: string) => void
  onToggleDone: (task: TaskData) => void
  onUpdate: (id: string, patch: TaskPatch) => Promise<boolean>
  onDuplicate: (task: TaskData) => void
  onDelete: (task: TaskData) => void
}) {
  const done = task.status === 'done'
  return (
    <div className="noema-row group/row" data-selected={selected || undefined}>
      <span
        className={cn(
          'flex shrink-0 items-center transition-opacity duration-150',
          selected || selectionActive
            ? 'opacity-100'
            : 'opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100'
        )}
      >
        <Checkbox
          checked={selected}
          onCheckedChange={() => onToggleSelected(task.id)}
          aria-label={`Select ${task.title}`}
          className="h-4 w-4"
        />
      </span>
      <button
        type="button"
        className="noema-checkbtn"
        data-checked={done || undefined}
        aria-pressed={done}
        aria-label={done ? `Reopen ${task.title}` : `Mark ${task.title} as done`}
        onClick={() => onToggleDone(task)}
      />
      <TaskPrioritySelect
        value={task.priority}
        compact
        onChange={(p) => void onUpdate(task.id, { priority: p })}
      />
      <button
        type="button"
        onClick={() => onOpen(task.id)}
        title={task.title}
        className={cn(
          'min-w-0 flex-1 truncate text-left text-sm font-medium text-foreground transition-colors hover:text-brand-text',
          done && 'text-muted-foreground line-through hover:text-foreground/80'
        )}
      >
        {task.title}
      </button>
      <DueDateChip dueDate={task.dueDate} completed={done} size="xs" />
      <AssigneeBadge user={task.assignee} className="hidden sm:flex" />
      {task.project && (
        <span className="hidden shrink-0 items-center gap-1.5 rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground md:inline-flex">
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: task.project.color }}
            aria-hidden="true"
          />
          {task.project.name}
        </span>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Actions for ${task.title}`}
            className="h-8 w-8 shrink-0 opacity-0 transition-opacity focus-visible:opacity-100 group-hover/row:opacity-100 group-focus-within/row:opacity-100 max-sm:opacity-100"
          >
            <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem onClick={() => onOpen(task.id)}>
            <Pencil className="h-4 w-4" aria-hidden="true" />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => onDuplicate(task)}>
            <Copy className="h-4 w-4" aria-hidden="true" />
            Duplicate
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-destructive focus:text-destructive"
            onClick={() => onDelete(task)}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Board (kanban)
// ---------------------------------------------------------------------------

function KanbanCardBody({ task }: { task: TaskData }) {
  const done = task.status === 'done'
  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <span
          className={cn(
            'line-clamp-2 min-w-0 text-sm font-medium leading-snug',
            done && 'text-muted-foreground line-through'
          )}
        >
          {task.title}
        </span>
        <TaskPriorityChip priority={task.priority} showLabel={false} className="mt-0.5" />
      </div>
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <DueDateChip dueDate={task.dueDate} completed={done} size="xs" />
        <AssigneeBadge user={task.assignee} className="h-5 w-5 text-[9px]" />
      </div>
    </>
  )
}

function SortableTaskCard({
  task,
  onOpen,
}: {
  task: TaskData
  onOpen: (id: string) => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
  })
  return (
    <button
      type="button"
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.35 : 1,
      }}
      className="noema-kanban-card w-full text-left"
      aria-label={task.title}
      onClick={() => onOpen(task.id)}
      {...attributes}
      {...listeners}
    >
      <KanbanCardBody task={task} />
    </button>
  )
}

function BoardColumn({
  statusKey,
  tasks,
  dragActive,
  onOpen,
  onCreate,
}: {
  statusKey: StatusKey
  tasks: TaskData[]
  dragActive: boolean
  onOpen: (id: string) => void
  onCreate: (input: CreateTaskInput) => Promise<boolean>
}) {
  const meta = TASK_STATUS_MAP[statusKey]
  const { setNodeRef, isOver } = useDroppable({ id: statusKey })
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <section
      ref={setNodeRef}
      className="noema-kanban-col"
      data-drop-active={isOver && dragActive ? true : undefined}
      aria-label={`${meta.label} column`}
    >
      <header className="flex items-center gap-2 px-1">
        <TaskStatusChip status={statusKey} size="xs" />
        <span className="noema-count text-xs font-medium text-muted-foreground">
          {tasks.length}
        </span>
        <Button
          variant="ghost"
          size="icon"
          className="ml-auto h-7 w-7"
          aria-label={`Add task to ${meta.label}`}
          onClick={() => {
            inputRef.current?.focus()
            inputRef.current?.scrollIntoView({ block: 'nearest' })
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </Button>
      </header>
      <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        <div className="flex flex-col gap-2">
          {tasks.map((t) => (
            <SortableTaskCard key={t.id} task={t} onOpen={onOpen} />
          ))}
        </div>
      </SortableContext>
      <QuickAdd
        status={statusKey}
        inputRef={inputRef}
        onCreate={onCreate}
        placeholder={`Add to ${meta.label}…`}
        ariaLabel={`Add a task to ${meta.label}`}
      />
    </section>
  )
}

// ---------------------------------------------------------------------------
// Task detail drawer
// ---------------------------------------------------------------------------

function TaskDetailSheet({
  task,
  members,
  projects,
  onClose,
  onUpdate,
  onDelete,
  onNavigate,
}: {
  task: TaskData | null
  members: TeamMember[]
  projects: ProjectSummary[]
  onClose: () => void
  onUpdate: (id: string, patch: TaskPatch) => Promise<boolean>
  onDelete: (task: TaskData) => void
  onNavigate: (path: string) => void
}) {
  const [titleDraft, setTitleDraft] = useState(task?.title ?? '')
  const [descDraft, setDescDraft] = useState(task?.description ?? '')
  // Reset drafts when a different task opens — adjusted during render (no effect).
  const [lastTaskId, setLastTaskId] = useState<string | null>(task?.id ?? null)
  const currentTaskId = task?.id ?? null
  if (currentTaskId !== lastTaskId) {
    setLastTaskId(currentTaskId)
    setTitleDraft(task?.title ?? '')
    setDescDraft(task?.description ?? '')
  }

  const saveTitle = () => {
    if (!task) return
    const trimmed = titleDraft.trim()
    if (!trimmed) {
      setTitleDraft(task.title)
      return
    }
    if (trimmed !== task.title) void onUpdate(task.id, { title: trimmed })
  }

  const saveDescription = () => {
    if (!task) return
    if ((descDraft.trim() || '') !== (task.description ?? '')) {
      void onUpdate(task.id, { description: descDraft })
    }
  }

  return (
    <Sheet
      open={task !== null}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <SheetContent side="right" className="gap-0 p-0 sm:max-w-md">
        {task && (
          <>
            <SheetHeader className="border-b px-5 pt-5 pb-4">
              <SheetTitle className="sr-only">{task.title}</SheetTitle>
              <SheetDescription className="sr-only">Task details</SheetDescription>
              <input
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={saveTitle}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur()
                  } else if (e.key === 'Escape') {
                    setTitleDraft(task.title)
                    e.currentTarget.blur()
                  }
                }}
                aria-label="Task title"
                className="noema-inline-edit w-full pr-10 text-lg font-semibold tracking-[-0.01em] outline-none"
              />
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                <span>Created {timeAgo(task.createdAt)}</span>
                <span aria-hidden="true">·</span>
                <span>Updated {timeAgo(task.updatedAt)}</span>
                {task.source === 'ai' && (
                  <span className="inline-flex items-center gap-1">
                    <Sparkles className="h-3.5 w-3.5 text-brand-text" aria-hidden="true" />
                    Extracted by Noema AI
                    {task.sourceType === 'knowledge' && task.sourceId && (
                      <button
                        type="button"
                        className="noema-link font-medium text-brand-text"
                        onClick={() => onNavigate(`/app/knowledge/${task.sourceId}`)}
                      >
                        View source
                      </button>
                    )}
                  </span>
                )}
              </div>
            </SheetHeader>

            <div className="noema-scroll flex-1 space-y-5 overflow-y-auto px-5 py-5">
              <div className="space-y-1.5">
                <p className="noema-label">Description</p>
                <Textarea
                  value={descDraft}
                  onChange={(e) => setDescDraft(e.target.value)}
                  onBlur={saveDescription}
                  placeholder="Add context, links, or next steps…"
                  aria-label="Task description"
                  className="min-h-24"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <p className="noema-label">Status</p>
                  <TaskStatusSelect
                    value={task.status}
                    onChange={(s) => void onUpdate(task.id, { status: s })}
                  />
                </div>
                <div className="space-y-1.5">
                  <p className="noema-label">Priority</p>
                  <TaskPrioritySelect
                    value={task.priority}
                    onChange={(p) => void onUpdate(task.id, { priority: p })}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <p className="noema-label">Due date</p>
                <div className="flex items-center gap-2">
                  <Input
                    type="date"
                    value={dueDateToInput(task.dueDate)}
                    onChange={(e) => {
                      const v = e.target.value
                      void onUpdate(task.id, { dueDate: v ? inputToDate(v) : null })
                    }}
                    aria-label="Due date"
                    className="flex-1"
                  />
                  {task.dueDate && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void onUpdate(task.id, { dueDate: null })}
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                      Clear
                    </Button>
                  )}
                </div>
              </div>
              <div className="space-y-1.5">
                <p className="noema-label">Assignee</p>
                <Select
                  value={task.assigneeId ?? 'none'}
                  onValueChange={(v) =>
                    void onUpdate(task.id, { assigneeId: v === 'none' ? null : v })
                  }
                >
                  <SelectTrigger className="w-full" aria-label="Assignee">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Unassigned</SelectItem>
                    {members.map((m) => (
                      <SelectItem key={m.userId} value={m.userId}>
                        {m.name ?? m.email}
                        {m.isYou ? ' (you)' : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <p className="noema-label">Project</p>
                <Select
                  value={task.projectId ?? 'none'}
                  onValueChange={(v) =>
                    void onUpdate(task.id, { projectId: v === 'none' ? null : v })
                  }
                >
                  <SelectTrigger className="w-full" aria-label="Project">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No project</SelectItem>
                    {projects.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <SheetFooter className="flex-row border-t px-5 py-4">
              <Button
                className="flex-1"
                onClick={() =>
                  void onUpdate(task.id, { status: task.status === 'done' ? 'todo' : 'done' })
                }
              >
                {task.status === 'done' ? (
                  <>
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    Reopen
                  </>
                ) : (
                  <>
                    <Check className="h-4 w-4" aria-hidden="true" />
                    Complete
                  </>
                )}
              </Button>
              <Button
                variant="outline"
                className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => onDelete(task)}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Delete
              </Button>
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}

// ---------------------------------------------------------------------------
// TasksView — List / Board / Calendar
// ---------------------------------------------------------------------------

export function TasksView() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const session = useSessionStore((s) => s.session)
  const workspaceId = session?.activeWorkspaceId ?? ''

  // ---- filters & view state -------------------------------------------------

  const [view, setView] = useState<ViewMode>('list')
  const [searchInput, setSearchInput] = useState('')
  const [q, setQ] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | StatusKey>('all')
  const [priorityFilter, setPriorityFilter] = useState<'all' | PriorityKey>('all')
  const [assigneeFilter, setAssigneeFilter] = useState('all')
  const [projectFilter, setProjectFilter] = useState('all')
  const [overdueOnly, setOverdueOnly] = useState(false)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [detailId, setDetailId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<TaskData | null>(null)
  const [extractOpen, setExtractOpen] = useState(false)
  const [extractText, setExtractText] = useState('')
  const [extractError, setExtractError] = useState<string | null>(null)
  const [calMonth, setCalMonth] = useState(() => new Date())
  const [calComposer, setCalComposer] = useState<string | null>(null)
  const [expandedDays, setExpandedDays] = useState<Set<string>>(new Set())
  const [activeDragId, setActiveDragId] = useState<string | null>(null)

  const listAddRef = useRef<HTMLInputElement>(null)
  const suppressCardClick = useRef(false)

  // Restore the persisted view choice after mount (avoids SSR mismatch),
  // then persist every change.
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(VIEW_STORAGE_KEY)
      if (saved === 'board' || saved === 'calendar') setView(saved)
    } catch {
      // storage unavailable — keep the default view
    }
  }, [])
  useEffect(() => {
    try {
      window.localStorage.setItem(VIEW_STORAGE_KEY, view)
    } catch {
      // storage unavailable — view still works for this session
    }
  }, [view])

  // Debounced search input → filter needle.
  useEffect(() => {
    const t = window.setTimeout(() => setQ(searchInput.trim()), 250)
    return () => window.clearTimeout(t)
  }, [searchInput])

  // ---- queries ---------------------------------------------------------------

  const tasksQuery = useQuery({
    queryKey: ['tasks', workspaceId],
    queryFn: () => api<TasksResponse>('/api/tasks'),
  })
  const teamQuery = useQuery({
    queryKey: ['team', workspaceId],
    queryFn: () => api<{ members: TeamMember[] }>('/api/team'),
  })
  const projectsQuery = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => api<{ projects: ProjectSummary[] }>('/api/projects'),
  })

  const tasks = tasksQuery.data?.tasks ?? []
  const members = teamQuery.data?.members ?? []
  const projects = projectsQuery.data?.projects ?? []
  const counts = tasksQuery.data?.counts

  const invalidateTasks = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['tasks'] })
    void queryClient.invalidateQueries({ queryKey: ['overview'] })
  }, [queryClient])

  // ---- mutations -------------------------------------------------------------

  const createMutation = useMutation({
    mutationFn: (input: CreateTaskInput) =>
      api<{ task: TaskData }>('/api/tasks', jsonBody(input)),
    onSuccess: () => {
      invalidateTasks()
      toast.success('Task created')
    },
    onError: (err: Error) => toast.error(err.message || 'Could not create the task'),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: TaskPatch }) =>
      api<{ task: TaskData }>(`/api/tasks/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(patch),
      }),
    onMutate: async ({ id, patch }) => {
      await queryClient.cancelQueries({ queryKey: ['tasks'] })
      const prev = queryClient.getQueryData<TasksResponse>(['tasks', workspaceId])
      queryClient.setQueryData<TasksResponse>(['tasks', workspaceId], (old) => {
        if (!old) return old
        return {
          ...old,
          tasks: old.tasks.map((t) => {
            if (t.id !== id) return t
            return {
              ...t,
              ...patch,
              completedAt:
                patch.status !== undefined
                  ? patch.status === 'done'
                    ? new Date().toISOString()
                    : null
                  : t.completedAt,
            }
          }),
        }
      })
      return { prev }
    },
    onError: (err: Error, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(['tasks', workspaceId], ctx.prev)
      toast.error(err.message || 'Could not update the task')
    },
    onSuccess: (_data, { patch }) => {
      invalidateTasks()
      if (patch.status !== undefined) {
        if (patch.status === 'done') toast.success('Task completed')
        else if (patch.status === 'todo') toast.success('Task reopened')
        else toast.success(`Moved to ${TASK_STATUS_MAP[patch.status].label}`)
      } else {
        toast.success('Task updated')
      }
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api<{ id: string }>(`/api/tasks/${id}`, { method: 'DELETE' }),
    onSuccess: (_data, id) => {
      invalidateTasks()
      setDetailId((cur) => (cur === id ? null : cur))
      setSelectedIds((cur) => {
        if (!cur.has(id)) return cur
        const next = new Set(cur)
        next.delete(id)
        return next
      })
      setDeleteTarget(null)
      toast.success('Task moved to trash — you can restore it later')
    },
    onError: (err: Error) => toast.error(err.message || 'Could not delete the task'),
  })

  const bulkMutation = useMutation({
    mutationFn: (input: { ids: string[]; action: 'complete' | 'delete' }) =>
      api<{ updated: number }>('/api/tasks/bulk', jsonBody(input)),
    onSuccess: (data, { action }) => {
      invalidateTasks()
      setSelectedIds(new Set())
      const noun = `${data.updated} task${data.updated === 1 ? '' : 's'}`
      toast.success(action === 'complete' ? `${noun} completed` : `${noun} moved to trash`)
    },
    onError: (err: Error) => toast.error(err.message || 'Bulk action failed'),
  })

  const reorderMutation = useMutation({
    mutationFn: (updates: ReorderUpdate[]) =>
      api<{ updated: number }>('/api/tasks/reorder', jsonBody({ updates })),
    onMutate: async (updates) => {
      await queryClient.cancelQueries({ queryKey: ['tasks'] })
      const prev = queryClient.getQueryData<TasksResponse>(['tasks', workspaceId])
      queryClient.setQueryData<TasksResponse>(['tasks', workspaceId], (old) => {
        if (!old) return old
        const byId = new Map(updates.map((u) => [u.id, u]))
        return {
          ...old,
          tasks: old.tasks.map((t) => {
            const u = byId.get(t.id)
            if (!u) return t
            return {
              ...t,
              status: u.status ?? t.status,
              order: u.order ?? t.order,
              completedAt:
                u.status !== undefined
                  ? u.status === 'done'
                    ? new Date().toISOString()
                    : null
                  : t.completedAt,
            }
          }),
        }
      })
      return { prev }
    },
    onError: (err: Error, _updates, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(['tasks', workspaceId], ctx.prev)
      toast.error(err.message || 'Could not save the new order')
    },
    onSettled: () => invalidateTasks(),
  })

  const extractMutation = useMutation({
    mutationFn: (text: string) =>
      api<{ tasks: TaskData[]; message?: string }>('/api/tasks/extract', jsonBody({ sourceType: 'text', text })),
    onSuccess: (data) => {
      setExtractOpen(false)
      setExtractText('')
      setExtractError(null)
      setView('list')
      invalidateTasks()
      if (data.tasks.length === 0) {
        toast.info(data.message ?? 'No actionable items found in this text.')
      } else {
        toast.success(
          `${data.tasks.length} action item${data.tasks.length === 1 ? '' : 's'} extracted`
        )
      }
    },
    onError: (err: Error) => setExtractError(err.message || 'Could not extract tasks'),
  })

  // ---- deep links (?new=1, ?focus=<id>) --------------------------------------

  const newHandled = useRef(false)
  useEffect(() => {
    if (router.query.get('new') !== '1') {
      // Param cleared — allow the next ?new=1 deep link to be honored
      // (e.g. opening the command palette twice while the view is open).
      if (newHandled.current && !router.query.get('focus')) newHandled.current = false
      return
    }
    if (newHandled.current) return
    newHandled.current = true
    setView('list')
    window.setTimeout(() => listAddRef.current?.focus(), 80)
    router.go('/app/tasks', { replace: true })
  }, [router])

  const focusHandled = useRef<string | null>(null)
  const tasksData = tasksQuery.data
  useEffect(() => {
    const focusId = router.query.get('focus')
    if (!focusId) {
      focusHandled.current = null
      return
    }
    if (focusHandled.current === focusId) return
    if (!tasksData) return
    focusHandled.current = focusId
    if (tasksData.tasks.some((t) => t.id === focusId)) {
      setDetailId(focusId)
    } else {
      toast.error('That task could not be found')
    }
    router.go('/app/tasks', { replace: true })
  }, [router, tasksData])

  // ---- derived data -----------------------------------------------------------

  const hasActiveFilters =
    q !== '' ||
    statusFilter !== 'all' ||
    priorityFilter !== 'all' ||
    assigneeFilter !== 'all' ||
    projectFilter !== 'all' ||
    overdueOnly

  const filtered = useMemo(() => {
    const needle = q.toLowerCase()
    return tasks.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false
      if (assigneeFilter === 'unassigned') {
        if (t.assigneeId !== null) return false
      } else if (assigneeFilter !== 'all' && t.assigneeId !== assigneeFilter) {
        return false
      }
      if (projectFilter === 'none') {
        if (t.projectId !== null) return false
      } else if (projectFilter !== 'all' && t.projectId !== projectFilter) {
        return false
      }
      if (overdueOnly) {
        if (!t.dueDate || t.status === 'done') return false
        if (new Date(t.dueDate).getTime() >= Date.now()) return false
      }
      if (needle && !t.title.toLowerCase().includes(needle)) return false
      return true
    })
  }, [tasks, q, statusFilter, priorityFilter, assigneeFilter, projectFilter, overdueOnly])

  const groups = useMemo(() => {
    const g: Record<StatusKey, TaskData[]> = { todo: [], in_progress: [], review: [], done: [] }
    for (const t of filtered) {
      const key = t.status as StatusKey
      if (g[key]) g[key].push(t)
    }
    for (const key of STATUS_KEYS) g[key].sort(byOrderThenCreated)
    return g
  }, [filtered])

  const taskById = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks])

  const detailTask = detailId ? (taskById.get(detailId) ?? null) : null

  const todayIso = localIsoDate(new Date())
  const calDays = useMemo(() => monthGrid(calMonth), [calMonth])
  const dayMap = useMemo(() => {
    const map = new Map<string, TaskData[]>()
    for (const t of filtered) {
      if (!t.dueDate) continue
      const d = new Date(t.dueDate)
      if (Number.isNaN(d.getTime())) continue
      const key = localIsoDate(d)
      const list = map.get(key)
      if (list) list.push(t)
      else map.set(key, [t])
    }
    return map
  }, [filtered])

  const activeDragTask = activeDragId ? (taskById.get(activeDragId) ?? null) : null

  // ---- handlers ----------------------------------------------------------------

  const switchView = useCallback((next: ViewMode) => {
    setView(next)
    setSelectedIds(new Set())
  }, [])

  const clearFilters = useCallback(() => {
    setSearchInput('')
    setQ('')
    setStatusFilter('all')
    setPriorityFilter('all')
    setAssigneeFilter('all')
    setProjectFilter('all')
    setOverdueOnly(false)
  }, [])

  const createTask = useCallback(
    async (input: CreateTaskInput): Promise<boolean> => {
      try {
        await createMutation.mutateAsync(input)
        return true
      } catch {
        return false
      }
    },
    [createMutation]
  )

  const updateTask = useCallback(
    async (id: string, patch: TaskPatch): Promise<boolean> => {
      try {
        await updateMutation.mutateAsync({ id, patch })
        return true
      } catch {
        return false
      }
    },
    [updateMutation]
  )

  const toggleDone = useCallback(
    (task: TaskData) => {
      void updateTask(task.id, { status: task.status === 'done' ? 'todo' : 'done' })
    },
    [updateTask]
  )

  const duplicateTask = useCallback(
    (task: TaskData) => {
      createMutation.mutate({
        title: `${task.title} (copy)`,
        description: task.description,
        status: task.status as StatusKey,
        priority: task.priority as PriorityKey,
        dueDate: task.dueDate,
        assigneeId: task.assigneeId,
        projectId: task.projectId,
      })
    },
    [createMutation]
  )

  const toggleSelected = useCallback((id: string) => {
    setSelectedIds((cur) => {
      const next = new Set(cur)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const clearSelection = useCallback(() => setSelectedIds(new Set()), [])

  const runBulk = useCallback(
    (action: 'complete' | 'delete') => {
      const ids = [...selectedIds]
      if (ids.length === 0) return
      bulkMutation.mutate({ ids, action })
    },
    [selectedIds, bulkMutation]
  )

  const toggleCollapse = useCallback((key: string) => {
    setCollapsed((cur) => {
      const next = new Set(cur)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }, [])

  const openDetail = useCallback((id: string) => {
    if (!suppressCardClick.current) setDetailId(id)
  }, [])

  const focusFirstTask = useCallback(() => {
    switchView('list')
    window.setTimeout(() => listAddRef.current?.focus(), 80)
  }, [switchView])

  // ---- kanban drag & drop --------------------------------------------------------

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  const handleDragStart = useCallback((event: DragStartEvent) => {
    setActiveDragId(String(event.active.id))
  }, [])

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event
      const activeId = String(active.id)
      setActiveDragId(null)
      // Swallow the click that follows a real drag (otherwise it opens the drawer).
      suppressCardClick.current = true
      window.setTimeout(() => {
        suppressCardClick.current = false
      }, 80)
      if (!over || activeId === String(over.id)) return

      const dragged = taskById.get(activeId)
      if (!dragged) return
      const sourceStatus = dragged.status as StatusKey

      // Resolve the target column — either the column itself or a card's column.
      let targetStatus: StatusKey | null = null
      let anchorId: string | null = null
      if (STATUS_KEYS.includes(String(over.id) as StatusKey)) {
        targetStatus = String(over.id) as StatusKey
      } else {
        const overTask = taskById.get(String(over.id))
        if (!overTask) return
        targetStatus = overTask.status as StatusKey
        anchorId = overTask.id
      }

      const updates: ReorderUpdate[] = []
      if (targetStatus === sourceStatus) {
        // Same column: move to the hovered position (or the end of the column).
        const col = groups[sourceStatus]
        const from = col.findIndex((t) => t.id === activeId)
        const to = anchorId ? col.findIndex((t) => t.id === anchorId) : col.length - 1
        if (from === -1 || to === -1 || from === to) return
        arrayMove(col, from, to).forEach((t, i) =>
          updates.push({ id: t.id, status: sourceStatus, order: i })
        )
      } else {
        // Cross column: insert before the hovered card (or append), reindex both.
        const target = groups[targetStatus]
        const at = anchorId ? target.findIndex((t) => t.id === anchorId) : -1
        const insertAt = at === -1 ? target.length : at
        groups[sourceStatus]
          .filter((t) => t.id !== activeId)
          .forEach((t, i) => updates.push({ id: t.id, status: sourceStatus, order: i }))
        ;[...target.slice(0, insertAt), dragged, ...target.slice(insertAt)].forEach((t, i) =>
          updates.push({ id: t.id, status: targetStatus, order: i })
        )
      }
      if (updates.length > 0) reorderMutation.mutate(updates)
    },
    [groups, taskById, reorderMutation]
  )

  // ---- shared state blocks --------------------------------------------------------

  const isError = tasksQuery.isError
  const isLoading = tasksQuery.isLoading

  const stateBlock = (() => {
    if (isError) {
      return (
        <ErrorNote
          message={
            tasksQuery.error instanceof Error ? tasksQuery.error.message : 'Could not load tasks'
          }
          onRetry={() => void tasksQuery.refetch()}
        />
      )
    }
    if (isLoading) return <LoadingRows rows={6} />
    if (tasks.length === 0) {
      return (
        <EmptyState
          icon={CheckSquare}
          title="No tasks yet"
          description="Capture your first action item — type in the composer, or let AI extract tasks from any text."
          action={{ label: 'Add your first task', onClick: focusFirstTask }}
        />
      )
    }
    if (filtered.length === 0) {
      return (
        <EmptyState
          icon={SearchX}
          title="No tasks match these filters"
          description="Try a different search or clear a filter to see more tasks."
          action={hasActiveFilters ? { label: 'Clear filters', onClick: clearFilters } : undefined}
          className="py-10"
        />
      )
    }
    return null
  })()

  // ---- render helpers -------------------------------------------------------------

  const listSections = (
    <div className="space-y-5">
      {TASK_STATUSES.map((s) => {
        const group = groups[s.key]
        if (group.length === 0 && hasActiveFilters) return null
        const isCollapsed = collapsed.has(s.key)
        return (
          <section key={s.key} aria-label={`${s.label} tasks`}>
            <button
              type="button"
              onClick={() => toggleCollapse(s.key)}
              aria-expanded={!isCollapsed}
              className="mb-1.5 flex w-full cursor-pointer items-center gap-2 rounded-lg px-1 py-1 transition-colors hover:bg-accent/50"
            >
              <ChevronDown
                className={cn(
                  'h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200',
                  isCollapsed && '-rotate-90'
                )}
                aria-hidden="true"
              />
              <TaskStatusChip status={s.key} size="xs" />
              <span className="noema-count text-xs font-medium text-muted-foreground">
                {group.length}
              </span>
            </button>
            {!isCollapsed && (
              <Stagger className="space-y-1.5" gap={0.04} y={8}>
                {group.map((task) => (
                  <StaggerItem key={task.id}>
                    <TaskRow
                      task={task}
                      selected={selectedIds.has(task.id)}
                      selectionActive={selectedIds.size > 0}
                      onToggleSelected={toggleSelected}
                      onOpen={setDetailId}
                      onToggleDone={toggleDone}
                      onUpdate={updateTask}
                      onDuplicate={duplicateTask}
                      onDelete={setDeleteTarget}
                    />
                  </StaggerItem>
                ))}
              </Stagger>
            )}
          </section>
        )
      })}
    </div>
  )

  const boardBlock = (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <div className="noema-kanban noema-scroll">
        {TASK_STATUSES.map((s) => (
          <BoardColumn
            key={s.key}
            statusKey={s.key}
            tasks={groups[s.key]}
            dragActive={activeDragId !== null}
            onOpen={openDetail}
            onCreate={createTask}
          />
        ))}
      </div>
      <DragOverlay>
        {activeDragTask ? (
          <motion.div initial={{ scale: 0.96 }} animate={{ scale: 1 }} transition={SPRING}>
            <div className="noema-kanban-card w-72 max-w-[82vw]" data-dragging="true">
              <KanbanCardBody task={activeDragTask} />
            </div>
          </motion.div>
        ) : null}
      </DragOverlay>
    </DndContext>
  )

  const calendarBlock = (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8"
            aria-label="Previous month"
            onClick={() => setCalMonth((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8"
            aria-label="Next month"
            onClick={() => setCalMonth((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="ml-1"
            onClick={() => {
              setCalMonth(new Date())
              setExpandedDays(new Set())
            }}
          >
            Today
          </Button>
        </div>
        <p className="text-sm font-semibold tracking-[-0.01em]">
          {calMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
        </p>
      </div>
      <div className="noema-cal-grid">
        {WEEKDAY_LABELS.map((w) => (
          <div key={w} className="noema-label pb-0.5 text-center">
            {w}
          </div>
        ))}
        {calDays.map((day) => {
          const iso = localIsoDate(day)
          const isToday = iso === todayIso
          const outside = day.getMonth() !== calMonth.getMonth()
          const dayTasks = dayMap.get(iso) ?? []
          const expanded = expandedDays.has(iso)
          const visibleTasks = expanded ? dayTasks : dayTasks.slice(0, 3)
          const hiddenCount = dayTasks.length - visibleTasks.length
          return (
            <div
              key={iso}
              className="noema-cal-cell cursor-pointer"
              data-today={isToday || undefined}
              data-outside={outside || undefined}
              onClick={() => {
                if (calComposer !== iso) {
                  setCalComposer(iso)
                  setExpandedDays((cur) => {
                    const next = new Set(cur)
                    next.delete(iso)
                    return next
                  })
                }
              }}
            >
              <div className="flex items-center justify-between">
                <span
                  className={cn(
                    'noema-count text-xs font-semibold',
                    isToday ? 'text-brand-text' : 'text-muted-foreground'
                  )}
                >
                  {day.getDate()}
                </span>
                {dayTasks.length > 0 && (
                  <span className="noema-count text-[10px] text-muted-foreground">
                    {dayTasks.length}
                  </span>
                )}
              </div>
              <div className="flex min-h-0 flex-col gap-1">
                {visibleTasks.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    title={t.title}
                    onClick={(e) => {
                      e.stopPropagation()
                      setDetailId(t.id)
                    }}
                    className={cn(
                      'flex w-full cursor-pointer items-center gap-1.5 rounded-md bg-muted/80 px-1.5 py-1 text-left text-[11px] leading-tight transition-colors hover:bg-accent',
                      t.status === 'done' && 'opacity-60'
                    )}
                  >
                    <span
                      className={cn(
                        'h-1.5 w-1.5 shrink-0 rounded-full',
                        PRIORITY_DOT_CLASS[t.priority] ?? PRIORITY_DOT_CLASS.normal
                      )}
                      aria-hidden="true"
                    />
                    <span
                      className={cn(
                        'min-w-0 flex-1 truncate',
                        t.status === 'done' && 'line-through'
                      )}
                    >
                      {t.title}
                    </span>
                  </button>
                ))}
                {hiddenCount > 0 && (
                  <button
                    type="button"
                    className="cursor-pointer px-0.5 text-left text-[10px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                    onClick={(e) => {
                      e.stopPropagation()
                      setExpandedDays((cur) => new Set(cur).add(iso))
                    }}
                  >
                    +{hiddenCount} more
                  </button>
                )}
                {expanded && dayTasks.length > 3 && (
                  <button
                    type="button"
                    className="cursor-pointer px-0.5 text-left text-[10px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                    onClick={(e) => {
                      e.stopPropagation()
                      setExpandedDays((cur) => {
                        const next = new Set(cur)
                        next.delete(iso)
                        return next
                      })
                    }}
                  >
                    Show less
                  </button>
                )}
                {calComposer === iso && (
                  <QuickAdd
                    presetDueDate={iso}
                    autoFocus
                    closeOnBlurEmpty
                    onClose={() => setCalComposer(null)}
                    onCreate={createTask}
                    placeholder="Add on this day…"
                    ariaLabel={`Add a task due ${day.toLocaleDateString('en-US', {
                      month: 'long',
                      day: 'numeric',
                    })}`}
                  />
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )

  // ---- render ------------------------------------------------------------------

  return (
    <div className="space-y-6 pb-16 sm:pb-6">
      <PageHeader
        eyebrow="Execution"
        title="Tasks"
        description="Turn knowledge into finished work — capture, assign, and execute every action item."
        actions={
          <>
            <Button variant="outline" onClick={() => setExtractOpen(true)}>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Extract with AI
            </Button>
            <Button onClick={focusFirstTask}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New task
            </Button>
          </>
        }
      />

      {/* Stat row — click a tile to filter */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatTile
          label="Total"
          value={counts ? counts.total : 0}
          hint="everything on your plate"
          icon={<ListTodo className="h-4 w-4" aria-hidden="true" />}
          onClick={clearFilters}
        />
        <StatTile
          label="In progress"
          value={counts ? counts.byStatus.in_progress : 0}
          hint="being worked on"
          icon={<Loader2 className="h-4 w-4 animate-spin [animation-duration:3s]" aria-hidden="true" />}
          onClick={() => {
            setStatusFilter('in_progress')
            setPriorityFilter('all')
            setOverdueOnly(false)
          }}
        />
        <StatTile
          label="Urgent"
          value={counts ? counts.urgent : 0}
          hint="needs attention now"
          icon={<Flame className="h-4 w-4" aria-hidden="true" />}
          onClick={() => {
            setPriorityFilter('urgent')
            setStatusFilter('all')
            setOverdueOnly(false)
          }}
        />
        <StatTile
          label="Overdue"
          value={counts ? counts.overdue : 0}
          hint="past their due date"
          icon={<TriangleAlert className="h-4 w-4" aria-hidden="true" />}
          onClick={() => {
            setOverdueOnly(true)
            setStatusFilter('all')
            setPriorityFilter('all')
          }}
        />
        <StatTile
          label="Done"
          value={counts ? counts.byStatus.done : 0}
          hint="wrapped up"
          icon={<CircleCheck className="h-4 w-4" aria-hidden="true" />}
          onClick={() => {
            setStatusFilter('done')
            setPriorityFilter('all')
            setOverdueOnly(false)
          }}
        />
      </div>

      {/* Sticky viewbar — view switch + filters + search */}
      <div className="noema-viewbar flex-wrap">
        <div className="noema-seg shrink-0" role="group" aria-label="Choose a view">
          {VIEW_TABS.map((v) => (
            <button
              key={v.key}
              type="button"
              className="noema-seg-item cursor-pointer"
              data-active={view === v.key || undefined}
              aria-pressed={view === v.key}
              onClick={() => switchView(v.key)}
            >
              <v.icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{v.label}</span>
            </button>
          ))}
        </div>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <Select
            value={statusFilter}
            onValueChange={(v) => setStatusFilter(v as 'all' | StatusKey)}
          >
            <SelectTrigger size="sm" className="w-[126px]" aria-label="Filter by status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {TASK_STATUSES.map((s) => (
                <SelectItem key={s.key} value={s.key}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={priorityFilter}
            onValueChange={(v) => setPriorityFilter(v as 'all' | PriorityKey)}
          >
            <SelectTrigger size="sm" className="w-[124px]" aria-label="Filter by priority">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All priorities</SelectItem>
              {TASK_PRIORITIES.map((p) => (
                <SelectItem key={p.key} value={p.key}>
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={assigneeFilter} onValueChange={setAssigneeFilter}>
            <SelectTrigger size="sm" className="w-[148px]" aria-label="Filter by assignee">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All assignees</SelectItem>
              <SelectItem value="unassigned">Unassigned</SelectItem>
              {members.map((m) => (
                <SelectItem key={m.userId} value={m.userId}>
                  {m.name ?? m.email}
                  {m.isYou ? ' (you)' : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={projectFilter} onValueChange={setProjectFilter}>
            <SelectTrigger size="sm" className="w-[148px]" aria-label="Filter by project">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All projects</SelectItem>
              <SelectItem value="none">No project</SelectItem>
              {projects.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="noema-inset noema-field flex h-8 min-w-0 flex-1 items-center gap-2 pl-3 pr-1.5 sm:max-w-56">
            <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search tasks…"
              aria-label="Search tasks by title"
              className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
            {searchInput !== '' && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                aria-label="Clear search"
                className="flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
        {hasActiveFilters && (
          <Button variant="ghost" size="sm" className="shrink-0" onClick={clearFilters}>
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Clear filters
          </Button>
        )}
      </div>

      {/* Views */}
      {view === 'list' && (
        <FadeIn delay={0.05} className="space-y-4">
          {!isError && <QuickAdd status="todo" inputRef={listAddRef} onCreate={createTask} />}
          {stateBlock ?? listSections}
        </FadeIn>
      )}
      {view === 'board' && <FadeIn delay={0.05}>{stateBlock ?? boardBlock}</FadeIn>}
      {view === 'calendar' && <FadeIn delay={0.05}>{stateBlock ?? calendarBlock}</FadeIn>}

      {/* Bulk-action bar — appears when 2+ rows are selected */}
      {view === 'list' && selectedIds.size >= 2 && (
        <motion.div
          initial={{ opacity: 0, y: 16, x: '-50%', scale: 0.96 }}
          animate={{ opacity: 1, y: 0, x: '-50%', scale: 1 }}
          transition={SPRING}
          className="fixed bottom-6 left-1/2 z-40"
        >
          <div className="noema-bulkbar">
            <span className="noema-count px-0.5 text-sm font-semibold">
              {selectedIds.size} selected
            </span>
            <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
            <Button variant="ghost" size="sm" onClick={() => runBulk('complete')}>
              <Check className="h-4 w-4" aria-hidden="true" />
              Complete
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => runBulk('delete')}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Delete
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              aria-label="Clear selection"
              onClick={clearSelection}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </motion.div>
      )}

      {/* Task detail drawer */}
      <TaskDetailSheet
        task={detailTask}
        members={members}
        projects={projects}
        onClose={() => setDetailId(null)}
        onUpdate={updateTask}
        onDelete={setDeleteTarget}
        onNavigate={(path) => router.go(path)}
      />

      {/* Delete confirmation */}
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{deleteTarget?.title}”?</AlertDialogTitle>
            <AlertDialogDescription>
              This moves the task to trash. You can restore it later from the trash view.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => {
                if (deleteTarget) deleteMutation.mutate(deleteTarget.id)
              }}
            >
              Delete task
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* AI extraction */}
      <Dialog
        open={extractOpen}
        onOpenChange={(open) => {
          setExtractOpen(open)
          if (!open) setExtractError(null)
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Extract tasks with AI</DialogTitle>
            <DialogDescription>
              Paste notes or raw text — Noema AI proposes a focused set of action items.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={extractText}
            onChange={(e) => setExtractText(e.target.value)}
            placeholder="Paste meeting notes, a project brief, or any text…"
            aria-label="Text to analyze"
            className="min-h-32"
          />
          {extractText.trim().length < 20 && (
            <p className="text-xs text-muted-foreground">
              Add a sentence or two — at least 20 characters.
            </p>
          )}
          {extractError && <ErrorNote message={extractError} />}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setExtractOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => extractMutation.mutate(extractText.trim())}
              disabled={extractMutation.isPending || extractText.trim().length < 20}
            >
              {extractMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              )}
              {extractMutation.isPending ? 'Extracting…' : 'Extract tasks'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
