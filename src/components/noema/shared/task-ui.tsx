// Shared task primitives — statuses, priorities, due dates, assignees.
// ClickUp-style color-coded chips that stay inside the Noema Ink & Gold system.
'use client'

import { useState } from 'react'
import {
  ArrowRight,
  CalendarDays,
  Check,
  ChevronDown,
  CircleDashed,
  CircleDot,
  Flame,
  Inbox,
  Loader2,
  Signal,
  SignalHigh,
  SignalLow,
  SignalMedium,
  User as UserIcon,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

export interface TaskStatusMeta {
  key: 'todo' | 'in_progress' | 'review' | 'done'
  label: string
  tone: 'brand' | 'success' | 'warning' | 'neutral'
  icon: LucideIcon
}

export const TASK_STATUSES: TaskStatusMeta[] = [
  { key: 'todo', label: 'To do', tone: 'neutral', icon: CircleDashed },
  { key: 'in_progress', label: 'In progress', tone: 'brand', icon: Loader2 },
  { key: 'review', label: 'In review', tone: 'warning', icon: CircleDot },
  { key: 'done', label: 'Done', tone: 'success', icon: Check },
]

export const TASK_STATUS_MAP = Object.fromEntries(
  TASK_STATUSES.map((s) => [s.key, s])
) as Record<TaskStatusMeta['key'], TaskStatusMeta>

export interface TaskPriorityMeta {
  key: 'urgent' | 'high' | 'normal' | 'low'
  label: string
  tone: 'danger' | 'warning' | 'neutral' | 'muted'
  icon: LucideIcon
}

export const TASK_PRIORITIES: TaskPriorityMeta[] = [
  { key: 'urgent', label: 'Urgent', tone: 'danger', icon: Flame },
  { key: 'high', label: 'High', tone: 'warning', icon: SignalHigh },
  { key: 'normal', label: 'Normal', tone: 'neutral', icon: SignalMedium },
  { key: 'low', label: 'Low', tone: 'muted', icon: SignalLow },
]

export const TASK_PRIORITY_MAP = Object.fromEntries(
  TASK_PRIORITIES.map((p) => [p.key, p])
) as Record<TaskPriorityMeta['key'], TaskPriorityMeta>

// ---------------------------------------------------------------------------
// Data shape returned by /api/tasks
// ---------------------------------------------------------------------------

export interface TaskData {
  id: string
  workspaceId?: string
  title: string
  description: string | null
  status: string
  priority: string
  dueDate: string | null
  assigneeId: string | null
  projectId: string | null
  source: string
  sourceType: string | null
  sourceId: string | null
  order: number
  completedAt: string | null
  createdAt: string
  updatedAt: string
  createdById: string
  project?: { id: string; name: string; color: string } | null
  assignee?: { id: string; name: string | null; email: string; avatarColor: string } | null
}

export interface TaskCounts {
  total: number
  byStatus: { todo: number; in_progress: number; review: number; done: number }
  urgent: number
  overdue: number
  dueSoon: number
  mine: number
}

// ---------------------------------------------------------------------------
// Chips
// ---------------------------------------------------------------------------

export function TaskStatusChip({
  status,
  size = 'sm',
  className,
}: {
  status: string
  size?: 'xs' | 'sm'
  className?: string
}) {
  const meta = TASK_STATUS_MAP[status as TaskStatusMeta['key']]
  const Icon = meta?.icon ?? CircleDashed
  const tone =
    meta?.tone === 'neutral' || !meta ? undefined : (meta?.tone as string)
  return (
    <span
      className={cn('noema-chip shrink-0', size === 'xs' && 'px-2 py-0 text-[11px]', className)}
      data-tone={tone}
    >
      <Icon
        className={cn('h-3 w-3', status === 'in_progress' && 'animate-spin')}
        aria-hidden="true"
        style={status === 'in_progress' ? { animationDuration: '3s' } : undefined}
      />
      {meta?.label ?? status}
    </span>
  )
}

export function TaskPriorityChip({
  priority,
  size = 'sm',
  showLabel = true,
  className,
}: {
  priority: string
  size?: 'xs' | 'sm'
  showLabel?: boolean
  className?: string
}) {
  const meta = TASK_PRIORITY_MAP[priority as TaskPriorityMeta['key']]
  const Icon = meta?.icon ?? Signal
  const tone = meta?.tone === 'muted' || !meta ? undefined : (meta?.tone as string)
  return (
    <span
      className={cn(
        'noema-chip shrink-0',
        size === 'xs' && 'px-2 py-0 text-[11px]',
        !showLabel && 'px-1.5',
        className
      )}
      data-tone={tone}
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      {showLabel && (meta?.label ?? priority)}
    </span>
  )
}

export function DueDateChip({
  dueDate,
  completed = false,
  size = 'sm',
  className,
}: {
  dueDate: string | null
  completed?: boolean
  size?: 'xs' | 'sm'
  className?: string
}) {
  if (!dueDate) return null
  const due = new Date(dueDate)
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const dueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate())
  const days = Math.round((dueDay.getTime() - today.getTime()) / (24 * 60 * 60 * 1000))

  let label = ''
  if (days < -1) label = `${Math.abs(days)}d overdue`
  else if (days === -1) label = 'Yesterday'
  else if (days === 0) label = 'Today'
  else if (days === 1) label = 'Tomorrow'
  else if (days < 7) label = due.toLocaleDateString('en-US', { weekday: 'short' })
  else label = due.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

  const overdue = days < 0 && !completed
  const soon = days >= 0 && days <= 2 && !completed
  return (
    <span
      className={cn(
        'noema-chip shrink-0 gap-1.5',
        size === 'xs' && 'px-2 py-0 text-[11px]',
        overdue && 'text-destructive',
        className
      )}
      data-tone={overdue ? 'danger' : soon ? 'warning' : undefined}
    >
      <CalendarDays className="h-3 w-3" aria-hidden="true" />
      {label}
    </span>
  )
}

// ---------------------------------------------------------------------------
// Interactive selectors (dropdown chips)
// ---------------------------------------------------------------------------

export function TaskStatusSelect({
  value,
  onChange,
  disabled = false,
  className,
}: {
  value: string
  onChange: (status: TaskStatusMeta['key']) => void
  disabled?: boolean
  className?: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        disabled={disabled}
        aria-label="Change status"
        className={cn(
          'rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/50',
          className
        )}
      >
        <TaskStatusChip status={value} className="cursor-pointer transition-transform hover:scale-[1.03]" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-44">
        {TASK_STATUSES.map((s) => (
          <DropdownMenuItem key={s.key} onClick={() => onChange(s.key)} className="gap-2.5">
            <s.icon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            <span className="flex-1">{s.label}</span>
            {value === s.key && <Check className="h-3.5 w-3.5 text-brand-text" aria-hidden="true" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function TaskPrioritySelect({
  value,
  onChange,
  disabled = false,
  compact = false,
  className,
}: {
  value: string
  onChange: (priority: TaskPriorityMeta['key']) => void
  disabled?: boolean
  compact?: boolean
  className?: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        disabled={disabled}
        aria-label="Change priority"
        className={cn(
          'rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/50',
          className
        )}
      >
        <TaskPriorityChip
          priority={value}
          showLabel={!compact}
          className="cursor-pointer transition-transform hover:scale-[1.03]"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-40">
        {TASK_PRIORITIES.map((p) => (
          <DropdownMenuItem key={p.key} onClick={() => onChange(p.key)} className="gap-2.5">
            <p.icon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            <span className="flex-1">{p.label}</span>
            {value === p.key && <Check className="h-3.5 w-3.5 text-brand-text" aria-hidden="true" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Small avatar button/initials for an assignee. */
export function AssigneeBadge({
  user,
  className,
}: {
  user: { id: string; name: string | null; email: string; avatarColor: string } | null | undefined
  className?: string
}) {
  if (!user) {
    return (
      <span
        className={cn(
          'flex h-6 w-6 items-center justify-center rounded-full border border-dashed border-border text-muted-foreground',
          className
        )}
        aria-hidden="true"
      >
        <UserIcon className="h-3 w-3" />
      </span>
    )
  }
  const initials = (user.name || user.email)
    .split(/\s+/)
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase()
  return (
    <span
      className={cn(
        'flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-semibold text-white ring-1 ring-white/60',
        className
      )}
      style={{ backgroundColor: user.avatarColor }}
      title={user.name || user.email}
    >
      {initials || <Inbox className="h-3 w-3" aria-hidden="true" />}
    </span>
  )
}

/** Progress arrow used between statuses in compact stat rows. */
export function StatusFlowArrow({ className }: { className?: string }) {
  return <ArrowRight className={cn('h-3 w-3 text-muted-foreground/60', className)} aria-hidden="true" />
}
