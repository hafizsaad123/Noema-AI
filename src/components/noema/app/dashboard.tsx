// Dashboard — the first screen of the workspace.
//
// v6 widget dashboard (ClickUp-grade): a warm hero strip with quick actions,
// the Noema AI command center at the top, live stat tiles, then a responsive
// widget grid — My tasks (one-click complete), a tasks-by-status donut, the
// activity timeline, the processing pipeline, agent tasks, a graph snapshot
// and recents. Every widget is a .noema-panel card with a consistent header.
'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { formatDistanceToNow } from 'date-fns'
import { toast } from 'sonner'
import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts'
import type { LucideIcon } from 'lucide-react'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Bot,
  ChartPie,
  FileText,
  FolderKanban,
  Link2,
  Library,
  ListTodo,
  Loader2,
  MessageSquareText,
  Network,
  NotebookPen,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  Scale,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react'

import { useRouter } from '@/app/router'
import { useSessionStore } from '@/app/session-store'
import { api, jsonBody, ApiError } from '@/lib/noema/client'
import { NoemaAiMark } from '@/components/noema/shared/logo'
import { AnimatedNumber, FadeIn, Reveal, Stagger, StaggerItem, Typewriter } from '@/components/noema/shared/motion'
import { StatTile } from '@/components/noema/shared/page'
import { ContentTypeIcon, StatusBadge, TYPE_LABELS } from '@/components/noema/shared/status'
import { EmptyState, ErrorNote, LoadingRows, SkeletonBlock, SkeletonCard } from '@/components/noema/shared/states'
import {
  DueDateChip,
  TASK_STATUSES,
  TaskPriorityChip,
  TaskStatusChip,
  type TaskCounts,
  type TaskData,
} from '@/components/noema/shared/task-ui'
import { WORKFLOW_LABELS } from '@/components/noema/shared/types'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface GraphNodeLite {
  id: string
  type: 'note' | 'project' | 'document'
  title: string
  color: string | null
  aiCreated: boolean
  projectId: string | null
}
interface GraphEdgeLite {
  id: string
  fromId: string
  toId: string
  origin: 'system' | 'ai' | 'user'
  kind: string
}
interface DashboardData {
  stats: {
    notes: number; ready: number; projects: number; documents: number
    connections: number; aiConnections: number; orphans: number
  }
  series: { notes: number[]; projects: number[]; documents: number[]; connections: number[] }
  graph: { nodes: GraphNodeLite[]; edges: GraphEdgeLite[]; stats: { nodes: number; edges: number; ai: number; user: number; system: number; orphans: number } }
  recentKnowledge: {
    id: string; title: string; contentType: string; status: string; summary: string | null
    sourceType: string; project: { id: string; name: string; color: string } | null; createdAt: string
  }[]
  recentProjects: { id: string; name: string; color: string; status: string; knowledgeCount: number }[]
  activity: { id: string; type: string; summary: string; actor: string; createdAt: string }[]
  activeTasks: { id: string; title: string; status: string; workflow: string; createdAt: string }[]
  processing: { id: string; title: string; status: string; progress: number }[]
}

/** Shape returned by GET /api/tasks. */
interface TasksPayload {
  tasks: TaskData[]
  counts: TaskCounts
}

interface CommandResult {
  type: 'note' | 'project' | 'document' | 'search' | 'connect' | 'question'
  item?: { id: string; title: string; summary: string | null; tags: string[]; projectId: string | null; status: string }
  project?: { id: string; name: string; description: string | null; color: string; status: string }
  document?: { id: string; title: string; docType: string; projectId: string | null }
  connections?: { id: string; otherId: string; otherTitle: string; kind: string; reason: string | null }[]
  query?: string
  hits?: { itemId: string; title: string; contentType: string; status: string; snippet: string }[]
  edge?: { id: string }
  from?: { id: string; title: string }
  to?: { id: string; title: string }
  unresolved?: boolean
  message?: string
  existing?: boolean
  reason?: string | null
  text?: string
}

type CommandKey = 'note' | 'project' | 'document' | 'search' | 'connect'

interface CommandDef {
  key: CommandKey | 'graph' | 'ask'
  label: string
  name: string
  description: string
  icon: LucideIcon
}

const COMMANDS: CommandDef[] = [
  { key: 'note', label: '/note', name: 'Capture a note', description: 'Noema AI structures it — title, tags, clean content', icon: NotebookPen },
  { key: 'project', label: '/project', name: 'Set up a project', description: 'AI names it, describes it, picks a color', icon: FolderKanban },
  { key: 'document', label: '/document', name: 'Draft a document', description: 'AI writes a complete markdown draft', icon: FileText },
  { key: 'search', label: '/search', name: 'Find anything', description: 'Search across your whole workspace', icon: Search },
  { key: 'connect', label: '/connect', name: 'Connect two things', description: 'AI links them in the knowledge graph', icon: Link2 },
  { key: 'graph', label: '/graph', name: 'Knowledge graph', description: 'See everything, connected', icon: Network },
  { key: 'ask', label: '/ask', name: 'Ask Noema AI', description: 'Grounded answers with sources', icon: MessageSquareText },
]

const CREATION_KEYS = new Set<CommandKey>(['note', 'project', 'document', 'search', 'connect'])

const ACTIVITY_ICONS: Record<string, LucideIcon> = {
  capture: Plus, processing: Loader2, agent: Bot, document: FileText,
  team: Users, decision: Scale, edit: Pencil, trash: Trash2, search: Search,
}

function activityIcon(type: string): LucideIcon {
  return ACTIVITY_ICONS[type] ?? MessageSquareText
}

function timeAgo(iso: string): string {
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true })
  } catch {
    return ''
  }
}

/** Donut colors for the tasks-by-status widget — the semantic hexes from the
 *  design tokens: neutral gray-brown, gold, warning, success. */
const STATUS_COLORS: Record<'todo' | 'in_progress' | 'review' | 'done', string> = {
  todo: '#77715F',
  in_progress: '#B8860B',
  review: '#B54708',
  done: '#0E7A4B',
}

/** Optimistic cache update: move one task to `done` and rebalance the counts. */
function moveTaskToDone(payload: TasksPayload, taskId: string): TasksPayload {
  const task = payload.tasks.find((t) => t.id === taskId)
  if (!task || task.status === 'done') return payload
  const byStatus = { ...payload.counts.byStatus }
  const from = task.status as keyof typeof byStatus
  if (from in byStatus) byStatus[from] = Math.max(0, byStatus[from] - 1)
  byStatus.done += 1
  return {
    ...payload,
    tasks: payload.tasks.map((t) =>
      t.id === taskId ? { ...t, status: 'done', completedAt: new Date().toISOString() } : t
    ),
    counts: { ...payload.counts, byStatus },
  }
}

// ---------------------------------------------------------------------------
// Sparkline — a thin gold thread of the last 14 days (muted when flat)
// ---------------------------------------------------------------------------

function Sparkline({ data, className }: { data: number[]; className?: string }) {
  const w = 96
  const h = 30
  const pad = 3
  const max = Math.max(1, ...data)
  const step = (w - pad * 2) / (data.length - 1)
  const pts = data.map((v, i) => `${(pad + i * step).toFixed(1)},${(h - pad - (v / max) * (h - pad * 2)).toFixed(1)}`)
  const flat = data.every((v) => v === 0)
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={cn('h-[24px] w-24', className)} aria-hidden="true">
      <polygon points={`${pad},${h - pad} ${pts.join(' ')} ${w - pad},${h - pad}`} fill="var(--brand)" opacity={flat ? 0 : 0.12} />
      <polyline
        points={pts.join(' ')}
        fill="none"
        stroke={flat ? 'var(--muted-foreground)' : 'var(--brand-deep)'}
        strokeOpacity={flat ? 0.4 : 0.9}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function weekTotal(series: number[]): number {
  return series.slice(-7).reduce((a, b) => a + b, 0)
}

// ---------------------------------------------------------------------------
// Graph snapshot (mini, static)
// ---------------------------------------------------------------------------

const TYPE_FILL: Record<GraphNodeLite['type'], string> = {
  note: 'var(--primary)',
  project: '#B8860B',
  document: '#C2410C',
}

function GraphSnapshot({ data, onOpen }: { data: DashboardData['graph']; onOpen: () => void }) {
  const layout = useMemo(() => {
    const nodes = data.nodes.slice(0, 60)
    const W = 320
    const H = 150
    const pos = new Map<string, { x: number; y: number }>()
    nodes.forEach((n, i) => {
      const r = 14 * Math.sqrt(i + 1)
      const a = i * 2.399963 // golden-angle spiral — deterministic, no jitter
      pos.set(n.id, { x: W / 2 + r * Math.cos(a) * 1.35, y: H / 2 + r * Math.sin(a) * 0.72 })
    })
    return { nodes, pos, W, H }
  }, [data.nodes])

  if (data.stats.nodes === 0) {
    return (
      <div className="flex h-44 flex-col items-center justify-center gap-2 p-6 text-center">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card noema-shadow-soft" aria-hidden="true">
          <Network className="h-5 w-5 text-muted-foreground" />
        </span>
        <p className="text-sm font-medium text-foreground">Your graph starts with your first note</p>
        <p className="max-w-[34ch] text-xs leading-relaxed text-muted-foreground">
          Noema AI connects everything you capture — automatically, as you work.
        </p>
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={onOpen}
      className="group relative block h-44 w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      aria-label="Open the knowledge graph"
    >
      <svg viewBox="0 0 320 150" className="h-full w-full" aria-hidden="true">
        {data.edges.map((e) => {
          const a = layout.pos.get(e.fromId)
          const b = layout.pos.get(e.toId)
          if (!a || !b) return null
          return (
            <line
              key={e.id}
              x1={a.x} y1={a.y} x2={b.x} y2={b.y}
              stroke={e.origin === 'ai' ? 'var(--brand-deep)' : e.origin === 'user' ? 'var(--foreground)' : 'var(--border)'}
              strokeOpacity={e.origin === 'ai' ? 0.55 : e.origin === 'user' ? 0.4 : 0.9}
              strokeWidth={e.origin === 'system' ? 1 : 1.4}
              strokeDasharray={e.origin === 'ai' ? '3 4' : undefined}
            />
          )
        })}
        {layout.nodes.map((n) => {
          const p = layout.pos.get(n.id)
          if (!p) return null
          return (
            <g key={n.id} transform={`translate(${p.x},${p.y})`}>
              {n.type === 'project' ? (
                <rect x={-6.5} y={-6.5} width={13} height={13} rx={4} fill={TYPE_FILL.project} stroke="var(--card)" strokeWidth={2} />
              ) : (
                <circle r={5.4} fill={TYPE_FILL[n.type]} stroke="var(--card)" strokeWidth={2} />
              )}
              {n.aiCreated && <circle cx={5} cy={-5} r={2} fill="#B8860B" stroke="var(--card)" strokeWidth={1} />}
            </g>
          )
        })}
      </svg>
      <span className="pointer-events-none absolute inset-0 bg-brand/0 transition-colors duration-200 group-hover:bg-brand/[0.05]" />
    </button>
  )
}

// ---------------------------------------------------------------------------
// Widget — the shared dashboard card: gold-soft icon tile + label header,
// body, optional footer. Panels stay quiet; only clickable ones lift.
// ---------------------------------------------------------------------------

function Widget({
  icon: Icon,
  title,
  action,
  footer,
  children,
  className,
  bodyClassName,
}: {
  icon: LucideIcon
  title: string
  action?: ReactNode
  footer?: ReactNode
  children: ReactNode
  className?: string
  bodyClassName?: string
}) {
  return (
    <section className={cn('noema-panel flex min-w-0 flex-col overflow-hidden rounded-2xl', className)}>
      <header className="flex items-center justify-between gap-3 border-b border-border/70 px-5 py-3.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-soft/70 text-brand-text"
            aria-hidden="true"
          >
            <Icon className="h-4 w-4" />
          </span>
          <h2 className="noema-label truncate">{title}</h2>
        </div>
        {action}
      </header>
      <div className={cn('min-w-0 flex-1 p-5', bodyClassName)}>{children}</div>
      {footer && <footer className="border-t border-border/70 px-5 py-2.5">{footer}</footer>}
    </section>
  )
}

function WidgetLink({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="noema-link inline-flex shrink-0 items-center gap-1 rounded-sm text-xs font-medium text-brand-text outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {label}
      <ArrowRight className="h-3 w-3" aria-hidden="true" />
    </button>
  )
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

export function Dashboard() {
  const { go } = useRouter()
  const queryClient = useQueryClient()
  const session = useSessionStore((s) => s.session)
  const refresh = useSessionStore((s) => s.refresh)
  const workspaceId = session?.activeWorkspaceId ?? ''

  const [skipping, setSkipping] = useState(false)

  const dashboardQuery = useQuery({
    queryKey: ['dashboard', workspaceId],
    queryFn: () =>
      api<DashboardData>(`/api/dashboard${workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : ''}`),
    refetchInterval: (query) => {
      const d = query.state.data
      if (!d) return false
      const busy = d.processing.length > 0 || d.activeTasks.length > 0
      return busy ? 3000 : false
    },
  })
  const data = dashboardQuery.data

  // ---- Tasks (v6 execution layer) --------------------------------------------
  const tasksQuery = useQuery({
    queryKey: ['tasks', workspaceId],
    queryFn: () =>
      api<TasksPayload>(`/api/tasks${workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : ''}`),
  })
  const tasks = tasksQuery.data?.tasks
  const taskCounts = tasksQuery.data?.counts

  // Tasks currently mid-checkmark — kept visible for the spring-pop animation.
  const [completingIds, setCompletingIds] = useState<ReadonlySet<string>>(new Set())

  const { mutate: completeTask } = useMutation({
    mutationFn: (taskId: string) =>
      api<{ task: TaskData }>(`/api/tasks/${encodeURIComponent(taskId)}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'done' }),
      }),
    onMutate: async (taskId) => {
      await queryClient.cancelQueries({ queryKey: ['tasks', workspaceId] })
      const previous = queryClient.getQueryData<TasksPayload>(['tasks', workspaceId])
      if (previous) {
        queryClient.setQueryData<TasksPayload>(['tasks', workspaceId], moveTaskToDone(previous, taskId))
      }
      return { previous }
    },
    onError: (err, _taskId, context) => {
      if (context?.previous) {
        queryClient.setQueryData<TasksPayload>(['tasks', workspaceId], context.previous)
      }
      toast.error(err instanceof Error ? err.message : 'Could not complete the task')
    },
    onSuccess: () => {
      toast.success('Task completed')
    },
    onSettled: (_data, _error, taskId) => {
      setCompletingIds((prev) => {
        if (!prev.has(taskId)) return prev
        const next = new Set(prev)
        next.delete(taskId)
        return next
      })
      void queryClient.invalidateQueries({ queryKey: ['tasks'] })
    },
  })

  const handleComplete = useCallback((taskId: string) => {
    if (completingIds.has(taskId)) return
    setCompletingIds((prev) => new Set(prev).add(taskId))
    // Let the checkmark finish its spring pop before the row gracefully leaves.
    window.setTimeout(() => completeTask(taskId), 320)
  }, [completingIds, completeTask])

  const openTasks = useMemo(() => {
    if (!tasks) return []
    const now = Date.now()
    return tasks
      .filter((t) => t.status !== 'done')
      .sort((a, b) => {
        const aOverdue = a.dueDate !== null && new Date(a.dueDate).getTime() < now ? 1 : 0
        const bOverdue = b.dueDate !== null && new Date(b.dueDate).getTime() < now ? 1 : 0
        if (aOverdue !== bOverdue) return bOverdue - aOverdue
        const aUrgent = a.priority === 'urgent' ? 1 : 0
        const bUrgent = b.priority === 'urgent' ? 1 : 0
        if (aUrgent !== bUrgent) return bUrgent - aUrgent
        const aDue = a.dueDate ? new Date(a.dueDate).getTime() : Number.POSITIVE_INFINITY
        const bDue = b.dueDate ? new Date(b.dueDate).getTime() : Number.POSITIVE_INFINITY
        return aDue - bDue
      })
      .slice(0, 6)
  }, [tasks])

  const openTaskCount = taskCounts ? Math.max(0, taskCounts.total - taskCounts.byStatus.done) : 0

  const statusSlices = useMemo(() => {
    if (!taskCounts) return []
    return TASK_STATUSES.map((s) => ({
      key: s.key,
      label: s.label,
      color: STATUS_COLORS[s.key],
      value: taskCounts.byStatus[s.key],
    })).filter((s) => s.value > 0)
  }, [taskCounts])

  // ---- Command center state -------------------------------------------------
  const [input, setInput] = useState('')
  const [activeCmd, setActiveCmd] = useState<CommandKey | null>(null)
  const [attachments, setAttachments] = useState<{ name: string; text: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<CommandResult | null>(null)
  const [resultError, setResultError] = useState<{ message: string; duplicateOf?: string } | null>(null)
  const lastPayload = useRef<{ text: string; mode: CommandKey | null } | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Slash palette state (same interaction model as the Noema AI composer).
  const [slashOpen, setSlashOpen] = useState(false)
  const [slashIndex, setSlashIndex] = useState(0)
  const slashDismissedFor = useRef<string | null>(null)

  const slashQuery = useMemo(() => {
    if (!input.startsWith('/')) return null
    const rest = input.slice(1)
    if (rest.includes(' ')) return null
    return rest.toLowerCase()
  }, [input])

  const slashItems = useMemo(() => {
    if (slashQuery === null) return []
    const q = slashQuery
    return COMMANDS.filter((c) => !q || c.label.slice(1).startsWith(q) || c.name.toLowerCase().includes(q))
  }, [slashQuery])

  useEffect(() => {
    if (slashQuery !== null && slashDismissedFor.current !== input) {
      setSlashOpen(true)
      setSlashIndex(0)
    }
    if (slashQuery === null) setSlashOpen(false)
  }, [slashQuery, input])

  const runCommand = useCallback((key: CommandDef['key']) => {
    if (key === 'graph') {
      go('/app/graph')
      return
    }
    if (key === 'ask') {
      go('/app/ask')
      return
    }
    setActiveCmd(key)
    setInput('')
    slashDismissedFor.current = null
    textareaRef.current?.focus()
  }, [go])

  const selectSlash = useCallback((c: CommandDef) => {
    setSlashOpen(false)
    slashDismissedFor.current = input
    runCommand(c.key)
  }, [input, runCommand])

  const invalidateAll = useCallback(() => {
    for (const key of ['dashboard', 'knowledge', 'projects', 'documents', 'graph', 'overview']) {
      void queryClient.invalidateQueries({ queryKey: [key] })
    }
  }, [queryClient])

  const send = useCallback(async (text: string, mode: CommandKey | null) => {
    if (busy) return
    setBusy(true)
    setResult(null)
    setResultError(null)
    lastPayload.current = { text, mode }
    try {
      const res = await api<CommandResult>('/api/ai/command', jsonBody({
        text,
        mode: mode ?? undefined,
        workspaceId: workspaceId || undefined,
        attachments: attachments.length ? attachments : undefined,
      }))
      if (res.type === 'question') {
        setInput('')
        setAttachments([])
        go(`/app/ask?q=${encodeURIComponent(res.text ?? text)}`)
        return
      }
      setResult(res)
      setInput('')
      setAttachments([])
      setActiveCmd(null)
      invalidateAll()
      if (res.type === 'note' && res.item) {
        toast.success('Note created by Noema AI', {
          action: { label: 'Open', onClick: () => go(`/app/knowledge/${res.item!.id}`) },
        })
      } else if (res.type === 'project' && res.project) {
        toast.success(`Project “${res.project.name}” set up by Noema AI`, {
          action: { label: 'Open', onClick: () => go(`/app/projects/${res.project!.id}`) },
        })
      } else if (res.type === 'document' && res.document) {
        toast.success('Document drafted by Noema AI', {
          action: { label: 'Open', onClick: () => go(`/app/documents/${res.document!.id}`) },
        })
      }
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Noema AI hit a snag. Please try again.'
      setResultError({
        message,
        duplicateOf: err instanceof ApiError ? (err.data as { duplicateOf?: string }).duplicateOf : undefined,
      })
    } finally {
      setBusy(false)
    }
  }, [attachments, busy, go, invalidateAll, workspaceId])

  const submit = useCallback(() => {
    if (slashOpen && slashItems.length > 0) {
      selectSlash(slashItems[Math.min(slashIndex, slashItems.length - 1)])
      return
    }
    const raw = input.trim()
    if (!raw && !activeCmd && attachments.length === 0) return

    // Typed "/command …" form (without the palette).
    if (!activeCmd && raw.startsWith('/')) {
      const [tok, ...rest] = raw.split(/\s+/)
      const key = tok.slice(1).toLowerCase()
      const restText = rest.join(' ').trim()
      const def = COMMANDS.find((c) => c.label.slice(1) === key)
      if (def) {
        if (def.key === 'graph' || def.key === 'ask') {
          setInput('')
          go(def.key === 'graph' ? '/app/graph' : '/app/ask')
          return
        }
        if (!restText) {
          runCommand(def.key)
          return
        }
        void send(restText, def.key as CommandKey)
        return
      }
      toast.error(`Unknown command “${tok}” — try /note, /project, /search…`)
      return
    }
    if (activeCmd) {
      if (!raw && attachments.length === 0) {
        toast.error('Add a few words — Noema AI will structure the rest.')
        return
      }
      void send(raw, activeCmd)
      return
    }
    void send(raw, null)
  }, [activeCmd, attachments.length, go, input, runCommand, selectSlash, send, slashIndex, slashItems, slashOpen])

  const onComposerKeyDown = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (slashOpen && slashItems.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setSlashIndex((i) => (i + 1) % slashItems.length)
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setSlashIndex((i) => (i - 1 + slashItems.length) % slashItems.length)
        return
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        selectSlash(slashItems[Math.min(slashIndex, slashItems.length - 1)])
        return
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        setSlashOpen(false)
        slashDismissedFor.current = input
        return
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      submit()
    }
  }, [input, selectSlash, slashIndex, slashItems, slashOpen, submit])

  const addFiles = useCallback(async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return
    const next: { name: string; text: string }[] = [...attachments]
    for (const f of Array.from(fileList).slice(0, 3 - attachments.length)) {
      const ext = f.name.split('.').pop()?.toLowerCase() ?? ''
      if (!['txt', 'md', 'markdown', 'csv', 'json', 'yml', 'yaml', 'log', 'xml', 'html'].includes(ext)) {
        toast('PDFs and images use the upload pipeline', {
          description: 'Attach works for text files — for everything else use Upload.',
          action: { label: 'Upload', onClick: () => go('/app/knowledge/new?tab=upload') },
        })
        continue
      }
      if (f.size > 32 * 1024) {
        toast.error(`${f.name} is over 32 KB — use Upload for large files.`)
        continue
      }
      try {
        const text = await f.text()
        next.push({ name: f.name, text })
      } catch {
        toast.error(`Could not read ${f.name}.`)
      }
    }
    if (next.length !== attachments.length) setAttachments(next.slice(0, 3))
  }, [attachments, go])

  // Auto-grow the composer.
  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`
  }, [input])

  const retry = useCallback(() => {
    const last = lastPayload.current
    if (last) void send(last.text, last.mode)
  }, [send])

  // ---- Greeting ----------------------------------------------------------------
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const displayName = session?.user.name || session?.user.email || 'there'
  const firstName = displayName.split(' ')[0].split('@')[0] || displayName
  const dateLine = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })

  const focusLine = useMemo(() => {
    if (!taskCounts) return 'Capture anything, connect everything, execute what matters.'
    if (taskCounts.overdue > 0) {
      return `${taskCounts.overdue} ${taskCounts.overdue === 1 ? 'task needs' : 'tasks need'} your attention — overdue.`
    }
    if (taskCounts.dueSoon > 0) {
      return `${taskCounts.dueSoon} ${taskCounts.dueSoon === 1 ? 'task is' : 'tasks are'} due within a week.`
    }
    const open = taskCounts.total - taskCounts.byStatus.done
    if (open > 0) return `${open} open ${open === 1 ? 'task' : 'tasks'} on your plate — all on track.`
    return 'Nothing on your plate — a clean slate.'
  }, [taskCounts])

  const skipOnboarding = async () => {
    setSkipping(true)
    try {
      await api('/api/onboarding', jsonBody({ skipped: true }))
      await refresh()
      toast.success('You can finish setup anytime')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not skip setup')
    } finally {
      setSkipping(false)
    }
  }

  const isLoading = dashboardQuery.isLoading || !data
  const isEmptyLibrary = data !== undefined && data.stats.notes === 0 && data.stats.projects === 0

  const stats = useMemo(() => {
    if (!data) return []
    return [
      { icon: Library, label: 'Notes', value: data.stats.notes, hint: `${data.stats.ready} ready`, spark: data.series.notes, href: '/app/knowledge' },
      { icon: FolderKanban, label: 'Projects', value: data.stats.projects, hint: 'Your workstreams', spark: data.series.projects, href: '/app/projects' },
      { icon: FileText, label: 'Documents', value: data.stats.documents, hint: 'Briefs & reports', spark: data.series.documents, href: '/app/documents' },
      { icon: Network, label: 'Connections', value: data.stats.connections, hint: `${data.stats.aiConnections} by Noema AI`, spark: data.series.connections, href: '/app/graph' },
    ]
  }, [data])

  const tasksHint = useMemo(() => {
    if (!taskCounts) return 'Plan & execute'
    if (taskCounts.overdue > 0) return `${taskCounts.overdue} overdue`
    if (taskCounts.urgent > 0) return `${taskCounts.urgent} urgent`
    if (openTaskCount > 0) return `${openTaskCount} open`
    return 'All clear'
  }, [openTaskCount, taskCounts])

  return (
    <div className="space-y-6">
      {/* Hero strip */}
      <FadeIn>
        <section
          aria-label="Today"
          className="noema-panel noema-topline relative overflow-hidden rounded-2xl"
        >
          <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div className="min-w-0">
              <p className="noema-label flex items-center gap-2">
                <span
                  className="noema-dot"
                  style={{ backgroundColor: 'var(--brand)' }}
                  data-pulse="true"
                  aria-hidden="true"
                />
                {dateLine}
              </p>
              <h1 className="noema-display-sm mt-1.5 text-[1.65rem] text-foreground sm:text-[1.85rem]">
                {greeting}, {firstName}
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{focusLine}</p>
            </div>
            <div className="flex shrink-0 flex-col items-start gap-2.5 sm:items-end">
              <p className="hidden items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs text-muted-foreground noema-shadow-soft lg:flex">
                <span
                  className="noema-dot"
                  style={{ backgroundColor: 'var(--brand)' }}
                  data-pulse="true"
                  aria-hidden="true"
                />
                Noema AI is watching your workspace
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  onClick={() => go('/app/ask')}
                  className="noema-press bg-[image:var(--brand-gradient)] text-[var(--brand-ink)] shadow-xs transition-opacity hover:opacity-90"
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  Ask Noema AI
                </Button>
                <Button size="sm" variant="outline" onClick={() => go('/app/knowledge/new')}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add knowledge
                </Button>
                <Button size="sm" variant="outline" onClick={() => go('/app/tasks?new=1')}>
                  <ListTodo className="h-4 w-4" aria-hidden="true" />
                  New task
                </Button>
              </div>
            </div>
          </div>
        </section>
      </FadeIn>

      {/* Onboarding banner */}
      {session && !session.user.onboarded && (
        <Reveal>
          <div className="noema-panel noema-topline flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <div className="flex items-start gap-3">
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-brand-deep/25 bg-brand-soft/70 text-brand-text"
                aria-hidden="true"
              >
                <Sparkles className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold text-foreground">Welcome to Noema AI</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  Finish setup or start exploring — your call.
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button size="sm" onClick={() => go('/app/onboarding')}>Set up your workspace</Button>
              <Button size="sm" variant="ghost" onClick={() => void skipOnboarding()} disabled={skipping}>Skip</Button>
            </div>
          </div>
        </Reveal>
      )}

      {/* AI command center */}
      <Reveal delay={0.05}>
        <section aria-label="Noema AI command center" className="noema-panel noema-topline relative rounded-2xl p-5 sm:p-6">
          <div className="flex items-center gap-3.5">
            <span className="noema-glow-sm relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl">
              <NoemaAiMark size={38} />
            </span>
            <div className="min-w-0">
              <h2 className="text-lg font-semibold tracking-[-0.015em] text-foreground">
                Create with Noema AI
              </h2>
              <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">
                Describe it once — AI captures, structures and connects it to everything you know.
              </p>
            </div>
          </div>

          {/* Composer */}
          <form
            className="relative mt-5"
            onSubmit={(e) => {
              e.preventDefault()
              submit()
            }}
          >
            {/* Slash palette */}
            {slashOpen && slashItems.length > 0 && (
              <div
                role="listbox"
                aria-label="Slash commands"
                className="noema-rise noema-panel noema-shadow-pop absolute bottom-full left-0 right-0 z-20 mb-2 max-h-72 overflow-y-auto p-1.5 noema-scroll"
              >
                <p className="noema-label px-2.5 pb-1 pt-1.5">Commands</p>
                {slashItems.map((c, i) => {
                  const Icon = c.icon
                  const selected = i === Math.min(slashIndex, slashItems.length - 1)
                  return (
                    <button
                      key={c.key}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onMouseEnter={() => setSlashIndex(i)}
                      onClick={() => selectSlash(c)}
                      className={cn(
                        'flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors duration-150',
                        selected
                          ? 'bg-brand/15 shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--brand-deep)_20%,transparent)]'
                          : 'hover:bg-accent/60'
                      )}
                    >
                      <span
                        className={cn(
                          'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors duration-150',
                          selected ? 'bg-brand-soft text-brand-text' : 'bg-accent text-foreground'
                        )}
                        aria-hidden="true"
                      >
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">
                          <span className="text-brand-text">{c.label}</span>
                          <span className="mx-1.5 text-muted-foreground" aria-hidden="true">·</span>
                          {c.name}
                        </span>
                        <span className="block text-xs text-muted-foreground">{c.description}</span>
                      </span>
                    </button>
                  )
                })}
                <p className="px-2.5 pb-1.5 pt-2 text-[11px] text-muted-foreground">
                  <kbd className="noema-kbd mr-1">↑↓</kbd> navigate
                  <kbd className="noema-kbd mx-1">↵</kbd> select
                  <kbd className="noema-kbd ml-1">esc</kbd> close
                </p>
              </div>
            )}

            <div
              className={cn(
                'noema-inset group transition-shadow duration-200 focus-within:shadow-[0_0_0_4px_color-mix(in_srgb,var(--brand)_16%,transparent)]',
                busy && 'noema-ring-live'
              )}
            >
              {(activeCmd || attachments.length > 0) && (
                <div className="flex flex-wrap items-center gap-1.5 border-b border-border/60 px-3 pb-2 pt-2.5">
                  {activeCmd && (() => {
                    const def = COMMANDS.find((c) => c.key === activeCmd)
                    const ActiveIcon = def?.icon
                    return (
                      <span className="noema-chip" data-tone="brand">
                        {ActiveIcon && <ActiveIcon className="h-3 w-3" aria-hidden="true" />}
                        {def?.label}
                        <button
                          type="button"
                          aria-label="Clear command"
                          className="-mr-1 rounded-full p-0.5 transition-colors hover:bg-brand/25"
                          onClick={() => setActiveCmd(null)}
                        >
                          <X className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </span>
                    )
                  })()}
                  {attachments.map((a, i) => (
                    <span key={`${a.name}-${i}`} className="noema-chip max-w-[220px]">
                      <Paperclip className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{a.name}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${a.name}`}
                        className="-mr-1 rounded-full p-0.5 transition-colors hover:bg-accent"
                        onClick={() => setAttachments((prev) => prev.filter((_, j) => j !== i))}
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <div className="relative">
                <textarea
                  ref={textareaRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={onComposerKeyDown}
                  rows={1}
                  placeholder={activeCmd ? `…${activeCmd === 'search' ? 'what are you looking for?' : activeCmd === 'connect' ? 'connect “A” and “B”…' : 'a few words will do — AI structures the rest'}` : ''}
                  aria-label="Noema AI command"
                  className="max-h-44 min-h-12 w-full resize-none bg-transparent px-4 py-3.5 text-[15px] leading-relaxed outline-none placeholder:text-muted-foreground"
                />
                {/* Live placeholder — cycles example prompts until focused or typed. */}
                {!activeCmd && input === '' && (
                  <span
                    className="pointer-events-none absolute inset-0 flex items-start px-4 py-3.5 text-[15px] leading-relaxed text-muted-foreground transition-opacity duration-200 group-focus-within:opacity-0"
                    aria-hidden="true"
                  >
                    <Typewriter
                      phrases={[
                        'Ask anything, or describe what to create…',
                        'Set up a project for…',
                        'Capture an idea before it escapes…',
                      ]}
                      typeSpeed={34}
                      deleteSpeed={18}
                      holdMs={2200}
                    />
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between gap-2 px-2.5 pb-2.5">
                <div className="flex min-w-0 items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-8 gap-1.5 px-2.5 text-xs text-muted-foreground"
                    onClick={() => fileInputRef.current?.click()}
                    aria-label="Attach a text file"
                  >
                    <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                    Attach
                  </Button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".txt,.md,.markdown,.csv,.json,.yml,.yaml,.log,.xml,.html"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      void addFiles(e.target.files)
                      e.target.value = ''
                    }}
                  />
                  <span className="hidden items-center gap-1 pl-1 text-[11px] text-muted-foreground sm:flex">
                    <kbd className="noema-kbd">/</kbd> skills
                    <kbd className="noema-kbd ml-1.5">↵</kbd> send
                  </span>
                </div>
                <Button
                  type="submit"
                  size="sm"
                  disabled={busy || (!input.trim() && attachments.length === 0 && !activeCmd)}
                  className="noema-press noema-ripple h-9 w-9 shrink-0 rounded-full bg-[image:var(--brand-gradient)] p-0 text-[var(--brand-ink)] shadow-xs transition-opacity hover:opacity-90"
                  aria-label="Send to Noema AI"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ArrowUp className="h-4 w-4" aria-hidden="true" />}
                </Button>
              </div>
            </div>
          </form>

          {/* Quick skills */}
          <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
            {COMMANDS.filter((c) => CREATION_KEYS.has(c.key as CommandKey)).map((c) => {
              const Icon = c.icon
              const on = activeCmd === c.key
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => (on ? setActiveCmd(null) : runCommand(c.key))}
                  /* `!` utilities are needed to layer hover gold over `.noema-chip` (unlayered) */
                  className={cn(
                    'noema-chip noema-press cursor-pointer',
                    !on && 'hover:border-brand-deep/40! hover:bg-brand/12! hover:text-brand-text!'
                  )}
                  data-tone={on ? 'brand' : undefined}
                  aria-pressed={on}
                >
                  <Icon className="h-3 w-3" aria-hidden="true" />
                  {c.label}
                </button>
              )
            })}
            <a href="#/app/ask" className="noema-link ml-auto inline-flex items-center gap-1 text-xs font-medium text-brand-text">
              Skills &amp; agents in Noema AI
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>

          {/* Result panel */}
          {(busy || result || resultError) && (
            <div className="mt-5" aria-live="polite">
              <div className="noema-inset p-4 sm:p-5">
                {busy && (
                  <div className="flex items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft/70">
                      <NoemaAiMark size={22} />
                    </span>
                    <p className="noema-shimmer text-sm font-medium text-foreground">Noema AI is working…</p>
                  </div>
                )}

                {!busy && resultError && (
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-destructive/10">
                      <AlertTriangle className="h-4 w-4 text-destructive" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-foreground">{resultError.duplicateOf ? 'Already captured' : 'Something went wrong'}</p>
                      <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{resultError.message}</p>
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        <Button size="sm" variant="outline" onClick={retry}>Try again</Button>
                        {resultError.duplicateOf && (
                          <Button size="sm" variant="outline" onClick={() => go(`/app/knowledge/${resultError.duplicateOf}`)}>
                            View it
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {!busy && result && result.type === 'note' && result.item && (
                  <div className="space-y-3">
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-success/10 text-success">
                        <NotebookPen className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">
                          Note created — <a href={`#/app/knowledge/${result.item.id}`} className="noema-link font-medium text-brand-text">{result.item.title}</a>
                        </p>
                        {result.item.summary && (
                          <p className="mt-0.5 line-clamp-2 text-sm leading-relaxed text-muted-foreground">{result.item.summary}</p>
                        )}
                        {result.item.tags.length > 0 && (
                          <p className="mt-2 flex flex-wrap gap-1.5">
                            {result.item.tags.map((t) => (
                              <span key={t} className="noema-chip">#{t}</span>
                            ))}
                          </p>
                        )}
                      </div>
                    </div>
                    {result.connections && result.connections.length > 0 && (
                      <div className="rounded-xl border border-border/60 bg-card p-3">
                        <p className="noema-label mb-1.5">Connected in the graph by Noema AI</p>
                        <ul className="space-y-1.5">
                          {result.connections.map((c) => (
                            <li key={c.id} className="flex items-start gap-2 text-sm">
                              <Link2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-text" aria-hidden="true" />
                              <span className="min-w-0">
                                <a href={`#/app/graph?focus=${result.item!.id}`} className="noema-link font-medium">
                                  {c.otherTitle}
                                </a>
                                {c.reason && <span className="block text-xs text-muted-foreground">{c.reason}</span>}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => go(`/app/knowledge/${result.item!.id}`)}>Open note</Button>
                      <Button size="sm" variant="ghost" onClick={() => go(`/app/graph?focus=${result.item!.id}`)}>View in graph</Button>
                    </div>
                  </div>
                )}

                {!busy && result && result.type === 'project' && result.project && (
                  <div className="space-y-3">
                    <div className="flex items-start gap-3">
                      <span
                        className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                        style={{ backgroundColor: `${result.project.color}1a`, color: result.project.color }}
                      >
                        <FolderKanban className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">
                          Project set up — <a href={`#/app/projects/${result.project.id}`} className="noema-link font-medium text-brand-text">{result.project.name}</a>
                        </p>
                        {result.project.description && (
                          <p className="mt-0.5 line-clamp-2 text-sm leading-relaxed text-muted-foreground">{result.project.description}</p>
                        )}
                      </div>
                    </div>
                    {result.connections && result.connections.length > 0 && (
                      <div className="rounded-xl border border-border/60 bg-card p-3">
                        <p className="noema-label mb-1.5">Connected in the graph by Noema AI</p>
                        <ul className="space-y-1.5">
                          {result.connections.map((c) => (
                            <li key={c.id} className="flex items-start gap-2 text-sm">
                              <Link2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-text" aria-hidden="true" />
                              <span className="min-w-0">
                                <a href={`#/app/graph?focus=${result.project!.id}`} className="noema-link font-medium">{c.otherTitle}</a>
                                {c.reason && <span className="block text-xs text-muted-foreground">{c.reason}</span>}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => go(`/app/projects/${result.project!.id}`)}>Open project</Button>
                      <Button size="sm" variant="ghost" onClick={() => go(`/app/graph?focus=${result.project!.id}`)}>View in graph</Button>
                    </div>
                  </div>
                )}

                {!busy && result && result.type === 'document' && result.document && (
                  <div className="space-y-3">
                    <div className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-orange-500/10 text-orange-700 dark:text-orange-400">
                        <FileText className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">
                          Document drafted — <a href={`#/app/documents/${result.document.id}`} className="noema-link font-medium text-brand-text">{result.document.title}</a>
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground capitalize">{result.document.docType} · full markdown draft ready</p>
                      </div>
                    </div>
                    {result.connections && result.connections.length > 0 && (
                      <div className="rounded-xl border border-border/60 bg-card p-3">
                        <p className="noema-label mb-1.5">Connected in the graph by Noema AI</p>
                        <ul className="space-y-1.5">
                          {result.connections.map((c) => (
                            <li key={c.id} className="flex items-start gap-2 text-sm">
                              <Link2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-text" aria-hidden="true" />
                              <span className="min-w-0">
                                <a href={`#/app/graph?focus=${result.document!.id}`} className="noema-link font-medium">{c.otherTitle}</a>
                                {c.reason && <span className="block text-xs text-muted-foreground">{c.reason}</span>}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => go(`/app/documents/${result.document!.id}`)}>Open document</Button>
                      <Button size="sm" variant="ghost" onClick={() => go(`/app/graph?focus=${result.document!.id}`)}>View in graph</Button>
                    </div>
                  </div>
                )}

                {!busy && result && result.type === 'search' && (
                  <div className="space-y-2.5">
                    <p className="text-sm font-medium">
                      {(result.hits?.length ?? 0) > 0
                        ? `Found ${result.hits?.length} match${result.hits?.length === 1 ? '' : 'es'} for “${result.query}”`
                        : `No matches for “${result.query}” in this workspace`}
                    </p>
                    <ul className="space-y-1.5">
                      {(result.hits ?? []).slice(0, 5).map((h) => (
                        <li key={h.itemId}>
                          <a
                            href={`#/app/knowledge/${h.itemId}`}
                            className="block rounded-lg border border-transparent px-3 py-2 transition-all duration-150 hover:border-border hover:bg-brand-soft/40"
                          >
                            <span className="block truncate text-sm font-medium">{h.title}</span>
                            <span className="mt-0.5 block line-clamp-1 text-xs text-muted-foreground">{h.snippet}</span>
                          </a>
                        </li>
                      ))}
                    </ul>
                    {(result.hits?.length ?? 0) > 0 && (
                      <Button size="sm" variant="ghost" onClick={() => go(`/app/search?q=${encodeURIComponent(result.query ?? '')}`)}>
                        Open in Search <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                )}

                {!busy && result && result.type === 'connect' && (
                  <div className="space-y-2.5">
                    {result.unresolved ? (
                      <div className="flex items-start gap-3">
                        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
                          <Link2 className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-foreground">Couldn&apos;t match those items</p>
                          <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">{result.message}</p>
                          <Button size="sm" variant="outline" className="mt-2.5" onClick={() => go('/app/graph')}>
                            Open the graph
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start gap-3">
                        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-success/10 text-success">
                          <Link2 className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium">
                            {result.existing ? 'Already connected — ' : 'Connected — '}
                            <span className="text-foreground">{result.from?.title}</span>
                            <span className="mx-1.5 text-muted-foreground" aria-hidden="true">↔</span>
                            <span className="text-foreground">{result.to?.title}</span>
                          </p>
                          {result.reason && <p className="mt-0.5 text-xs text-muted-foreground">{result.reason}</p>}
                          <Button size="sm" variant="outline" className="mt-2.5" onClick={() => go(`/app/graph?focus=${result.from?.id ?? ''}`)}>
                            View in graph
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </Reveal>

      {/* Error state */}
      {dashboardQuery.isError && (
        <ErrorNote
          message={dashboardQuery.error instanceof Error ? dashboardQuery.error.message : 'Could not load the dashboard'}
          onRetry={() => void dashboardQuery.refetch()}
        />
      )}

      {/* Stat tiles */}
      <section aria-label="Workspace stats">
        {isLoading ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="rounded-2xl border border-border bg-card p-4 noema-shadow-soft">
                <div className="flex items-center justify-between">
                  <SkeletonBlock className="h-3 w-20" />
                  <SkeletonBlock className="h-4 w-4 rounded-md" />
                </div>
                <div className="mt-3 flex items-end justify-between gap-3">
                  <SkeletonBlock className="h-7 w-14" />
                  <SkeletonBlock className="hidden h-[24px] w-24 sm:block" />
                </div>
                <SkeletonBlock className="mt-2.5 h-3 w-28" />
              </div>
            ))}
          </div>
        ) : (
          <Stagger className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5" gap={0.07}>
            {stats.map((s) => {
              const Icon = s.icon
              const week = weekTotal(s.spark)
              return (
                <StaggerItem key={s.label} className="h-full">
                  <StatTile
                    className="h-full"
                    label={s.label}
                    icon={<Icon className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => go(s.href)}
                    value={
                      <span className="flex w-full items-end justify-between gap-3">
                        <AnimatedNumber value={s.value} />
                        <Sparkline data={s.spark} className="mb-1 hidden shrink-0 sm:block" />
                      </span>
                    }
                    hint={
                      week > 0 ? (
                        <>
                          <span className="font-medium text-success">+{week} this week</span>
                          <span aria-hidden="true"> · </span>
                          {s.hint}
                        </>
                      ) : (
                        s.hint
                      )
                    }
                  />
                </StaggerItem>
              )
            })}
            <StaggerItem className="h-full">
              <StatTile
                className="h-full"
                label="Tasks"
                icon={<ListTodo className="h-4 w-4" aria-hidden="true" />}
                onClick={() => go('/app/tasks')}
                value={
                  tasksQuery.isLoading ? (
                    <SkeletonBlock className="h-7 w-14" />
                  ) : (
                    <AnimatedNumber value={openTaskCount} />
                  )
                }
                hint={tasksQuery.isLoading ? <SkeletonBlock className="h-3 w-16" /> : tasksHint}
              />
            </StaggerItem>
          </Stagger>
        )}
      </section>

      {/* Empty library guidance */}
      {isEmptyLibrary && (
        <Reveal>
          <div className="noema-panel rounded-2xl p-6 sm:p-8">
            <p className="noema-label mb-1.5">Get started</p>
            <h2 className="text-lg font-semibold tracking-[-0.015em] text-foreground">Three ways to begin</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              Add your first knowledge — Noema AI will index it, summarize it and connect it.
            </p>
            <div className="mt-5 grid w-full gap-3 sm:grid-cols-3 sm:gap-4">
              {[
                { icon: NotebookPen, title: 'Write a note with AI', description: 'Try /note in the command bar above.', act: () => { runCommand('note'); window.scrollTo({ top: 0, behavior: 'smooth' }) } },
                { icon: Upload, title: 'Upload a document', description: 'Files are extracted and summarized.', act: () => go('/app/knowledge/new?tab=upload') },
                { icon: MessageSquareText, title: 'Ask a question', description: 'Grounded answers with citations.', act: () => go('/app/ask') },
              ].map((c, i) => {
                const Icon = c.icon
                return (
                  <button
                    key={c.title}
                    type="button"
                    onClick={c.act}
                    className="noema-card noema-lift flex cursor-pointer flex-col gap-2.5 rounded-2xl p-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="flex items-center justify-between">
                      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-soft/70 text-brand-text" aria-hidden="true">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="noema-count text-xs font-semibold text-muted-foreground/70">{`0${i + 1}`}</span>
                    </span>
                    <span className="text-sm font-medium text-foreground">{c.title}</span>
                    <span className="text-xs leading-relaxed text-muted-foreground">{c.description}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </Reveal>
      )}

      {/* Widget grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-3" aria-busy="true" aria-label="Loading dashboard widgets">
          {Array.from({ length: 6 }).map((_, i) => (
            <SkeletonCard key={i} lines={4} className={i === 0 ? 'lg:col-span-2' : undefined} />
          ))}
        </div>
      ) : (
        <Stagger className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-3" gap={0.06}>
          {/* My tasks */}
          <StaggerItem className="flex h-full min-w-0 flex-col lg:col-span-2">
            <Widget
              icon={ListTodo}
              title="My tasks"
              className="flex-1"
              action={
                openTaskCount > 0 ? (
                  <span className="noema-chip noema-count shrink-0">{openTaskCount} open</span>
                ) : undefined
              }
              footer={<WidgetLink label="View all tasks" onClick={() => go('/app/tasks')} />}
            >
              {tasksQuery.isLoading ? (
                <LoadingRows rows={5} />
              ) : tasksQuery.isError ? (
                <ErrorNote
                  message={tasksQuery.error instanceof Error ? tasksQuery.error.message : 'Could not load tasks'}
                  onRetry={() => void tasksQuery.refetch()}
                />
              ) : openTasks.length === 0 ? (
                <EmptyState
                  className="border-0 bg-transparent py-10"
                  icon={ListTodo}
                  title="No open tasks"
                  description="Plan the next thing — it lives here with due dates and priorities."
                  action={{ label: 'New task', onClick: () => go('/app/tasks?new=1') }}
                />
              ) : (
                <div className="space-y-1.5">
                  {openTasks.map((t) => {
                    const completing = completingIds.has(t.id)
                    return (
                      <div key={t.id} className="noema-row group">
                        <button
                          type="button"
                          className="noema-checkbtn"
                          data-checked={completing}
                          disabled={completing}
                          aria-label={`Mark “${t.title}” as done`}
                          onClick={() => handleComplete(t.id)}
                        />
                        <button
                          type="button"
                          onClick={() => go(`/app/tasks?focus=${t.id}`)}
                          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {t.project && (
                            <span
                              className="h-1.5 w-1.5 shrink-0 rounded-full"
                              style={{ backgroundColor: t.project.color }}
                              aria-hidden="true"
                            />
                          )}
                          <span
                            className={cn(
                              'truncate text-sm font-medium text-foreground transition-colors duration-200',
                              completing && 'text-muted-foreground line-through'
                            )}
                          >
                            {t.title}
                          </span>
                        </button>
                        {t.status !== 'todo' && (
                          <TaskStatusChip status={t.status} size="xs" className="hidden sm:inline-flex" />
                        )}
                        <DueDateChip dueDate={t.dueDate} size="xs" />
                        <span title={t.priority} className="shrink-0">
                          <TaskPriorityChip priority={t.priority} size="xs" showLabel={false} />
                        </span>
                      </div>
                    )
                  })}
                </div>
              )}
            </Widget>
          </StaggerItem>

          {/* Tasks by status */}
          <StaggerItem className="flex h-full min-w-0 flex-col">
            <Widget
              icon={ChartPie}
              title="Tasks by status"
              className="flex-1"
              action={<WidgetLink label="View tasks" onClick={() => go('/app/tasks')} />}
            >
              {tasksQuery.isLoading ? (
                <div className="flex flex-col items-center gap-5">
                  <SkeletonBlock className="h-40 w-40 rounded-full" />
                  <div className="w-full space-y-2.5">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <SkeletonBlock key={i} className="h-3 w-full" />
                    ))}
                  </div>
                </div>
              ) : tasksQuery.isError ? (
                <ErrorNote
                  message={tasksQuery.error instanceof Error ? tasksQuery.error.message : 'Could not load tasks'}
                  onRetry={() => void tasksQuery.refetch()}
                />
              ) : (taskCounts?.total ?? 0) === 0 ? (
                <EmptyState
                  className="border-0 bg-transparent py-10"
                  icon={ChartPie}
                  title="No tasks yet"
                  description="Create your first task to see the breakdown."
                  action={{ label: 'New task', onClick: () => go('/app/tasks?new=1') }}
                />
              ) : (
                <>
                  <div className="relative mx-auto h-44 w-full max-w-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={statusSlices}
                          dataKey="value"
                          nameKey="label"
                          cx="50%"
                          cy="50%"
                          innerRadius={54}
                          outerRadius={76}
                          paddingAngle={statusSlices.length > 1 ? 2 : 0}
                          animationDuration={400}
                          stroke="none"
                        >
                          {statusSlices.map((s) => (
                            <Cell key={s.key} fill={s.color} />
                          ))}
                        </Pie>
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                      <span className="noema-count text-2xl font-semibold tracking-[-0.03em] text-foreground">
                        {taskCounts?.total ?? 0}
                      </span>
                      <span className="noema-label mt-1">tasks</span>
                    </div>
                  </div>
                  <ul className="mt-5 space-y-2">
                    {TASK_STATUSES.map((s) => (
                      <li key={s.key} className="flex items-center gap-2.5 text-sm">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: STATUS_COLORS[s.key] }}
                          aria-hidden="true"
                        />
                        <span className="flex-1 text-muted-foreground">{s.label}</span>
                        <span className="noema-count text-xs font-semibold text-foreground">
                          {taskCounts?.byStatus[s.key] ?? 0}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Widget>
          </StaggerItem>

          {/* Activity feed */}
          {!isEmptyLibrary && (
            <StaggerItem className="flex h-full min-w-0 flex-col">
              <Widget
                icon={Activity}
                title="Recent activity"
                className="flex-1"
                footer={<WidgetLink label="View all" onClick={() => go('/app/activity')} />}
              >
                {data.activity.length === 0 ? (
                  <EmptyState
                    className="border-0 bg-transparent py-10"
                    icon={MessageSquareText}
                    title="No activity yet"
                    description="It appears as you work."
                  />
                ) : (
                  <Stagger as="div" gap={0.05} className="noema-scroll max-h-80 overflow-y-auto pr-1">
                    {data.activity.slice(0, 8).map((ev) => {
                      const Icon = activityIcon(ev.type)
                      return (
                        <StaggerItem key={ev.id} y={10} className="flex items-start gap-3 rounded-lg px-1 py-2.5">
                          <span
                            className="noema-dot mt-[7px] shrink-0"
                            style={{ backgroundColor: 'var(--brand)' }}
                            data-pulse={ev.type === 'processing' ? 'true' : undefined}
                            aria-hidden="true"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="line-clamp-2 text-sm leading-snug text-foreground">{ev.summary}</p>
                            <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                              <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span className="truncate">{ev.actor}</span>
                              <span aria-hidden="true">·</span>
                              <span className="noema-count">{timeAgo(ev.createdAt)}</span>
                            </p>
                          </div>
                        </StaggerItem>
                      )
                    })}
                  </Stagger>
                )}
              </Widget>
            </StaggerItem>
          )}

          {/* Processing pipeline */}
          {!isEmptyLibrary && data.processing.length > 0 && (
            <StaggerItem className="flex h-full min-w-0 flex-col">
              <Widget
                icon={RefreshCw}
                title="Processing pipeline"
                className="flex-1"
                action={
                  <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                    <span
                      className="noema-dot"
                      style={{ backgroundColor: 'var(--brand)' }}
                      data-pulse="true"
                      aria-hidden="true"
                    />
                    <span className="noema-count">{data.processing.length}</span> in flight
                  </span>
                }
              >
                <div className="space-y-4">
                  {data.processing.map((p) => (
                    <a
                      key={p.id}
                      href={`#/app/knowledge/${p.id}`}
                      className="group block rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            className="noema-dot shrink-0"
                            style={{ backgroundColor: 'var(--brand)' }}
                            data-pulse="true"
                            aria-hidden="true"
                          />
                          <span className="truncate text-sm font-medium text-foreground transition-colors duration-150 group-hover:text-brand-text">
                            {p.title}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          <span className="noema-count text-xs text-muted-foreground">{p.progress}%</span>
                          <StatusBadge status={p.status} />
                        </span>
                      </div>
                      <div
                        className="noema-progress mt-2.5"
                        role="progressbar"
                        aria-valuenow={p.progress}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`Progress ${p.progress}%`}
                      >
                        <div className="noema-progress-bar" style={{ width: `${p.progress}%` }} />
                      </div>
                    </a>
                  ))}
                </div>
              </Widget>
            </StaggerItem>
          )}

          {/* Active agent tasks */}
          {!isEmptyLibrary && data.activeTasks.length > 0 && (
            <StaggerItem className="flex h-full min-w-0 flex-col">
              <Widget
                icon={Bot}
                title="Active agent tasks"
                className="flex-1"
                action={<WidgetLink label="All agents" onClick={() => go('/app/agents')} />}
              >
                <div className="space-y-1.5">
                  {data.activeTasks.map((t) => (
                    <a key={t.id} href={`#/app/agents/${t.id}`} className="noema-row group">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent transition-colors duration-200 group-hover:bg-brand-soft/70"
                        aria-hidden="true"
                      >
                        <Bot className="h-4 w-4 text-foreground" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{t.title}</span>
                        <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                          {WORKFLOW_LABELS[t.workflow] ?? t.workflow} · <span className="noema-count">{timeAgo(t.createdAt)}</span>
                        </span>
                      </span>
                      <StatusBadge status={t.status} className="shrink-0" />
                    </a>
                  ))}
                </div>
              </Widget>
            </StaggerItem>
          )}

          {/* Graph snapshot */}
          {!isEmptyLibrary && (
            <StaggerItem className="flex h-full min-w-0 flex-col">
              <Widget
                icon={Network}
                title="Knowledge graph"
                className="noema-lift flex-1"
                action={<WidgetLink label="Open graph" onClick={() => go('/app/graph')} />}
              >
                <div className="space-y-3">
                  <p className="noema-count text-xs text-muted-foreground">
                    {data.stats.connections > 0 || data.graph.stats.system > 0
                      ? `${data.graph.stats.nodes} ${data.graph.stats.nodes === 1 ? 'node' : 'nodes'} · ${data.graph.stats.edges} ${data.graph.stats.edges === 1 ? 'connection' : 'connections'} · ${data.stats.aiConnections} by Noema AI`
                      : `${data.graph.stats.nodes} ${data.graph.stats.nodes === 1 ? 'node' : 'nodes'} — connections appear as you work`}
                  </p>
                  <div className="noema-inset overflow-hidden">
                    <GraphSnapshot data={data.graph} onOpen={() => go('/app/graph')} />
                  </div>
                </div>
              </Widget>
            </StaggerItem>
          )}

          {/* Recent knowledge */}
          {!isEmptyLibrary && (
            <StaggerItem className="flex h-full min-w-0 flex-col">
              <Widget
                icon={BookOpen}
                title="Recent knowledge"
                className="flex-1"
                action={<WidgetLink label="View all" onClick={() => go('/app/knowledge')} />}
              >
                {data.recentKnowledge.length === 0 ? (
                  <EmptyState
                    className="border-0 bg-transparent py-10"
                    icon={NotebookPen}
                    title="Nothing yet"
                    description="The command bar above is the fastest way to start."
                  />
                ) : (
                  <div className="space-y-1.5">
                    {data.recentKnowledge.map((k) => (
                      <a
                        key={k.id}
                        href={`#/app/knowledge/${k.id}`}
                        className="noema-row noema-sheen group items-start"
                      >
                        <span
                          className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent transition-colors duration-200 group-hover:bg-brand-soft/70"
                          aria-hidden="true"
                        >
                          <ContentTypeIcon type={k.contentType} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{k.title}</span>
                          {k.summary && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{k.summary}</span>}
                          <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                            <StatusBadge status={k.status} />
                            <span>{TYPE_LABELS[k.contentType] ?? k.contentType}</span>
                            {k.project && (
                              <span className="inline-flex items-center gap-1">
                                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: k.project.color }} aria-hidden="true" />
                                {k.project.name}
                              </span>
                            )}
                            <span className="noema-count">{timeAgo(k.createdAt)}</span>
                          </span>
                        </span>
                      </a>
                    ))}
                  </div>
                )}
              </Widget>
            </StaggerItem>
          )}

          {/* Recent projects */}
          {!isEmptyLibrary && (
            <StaggerItem className="flex h-full min-w-0 flex-col">
              <Widget
                icon={FolderKanban}
                title="Recent projects"
                className="flex-1"
                action={<WidgetLink label="View all" onClick={() => go('/app/projects')} />}
              >
                {data.recentProjects.length === 0 ? (
                  <EmptyState
                    className="border-0 bg-transparent py-10"
                    icon={FolderKanban}
                    title="No projects yet"
                    description="Try /project in the command bar above."
                  />
                ) : (
                  <div className="space-y-1.5">
                    {data.recentProjects.map((p) => (
                      <a key={p.id} href={`#/app/projects/${p.id}`} className="noema-row">
                        <span className="noema-dot shrink-0" style={{ backgroundColor: p.color }} aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">{p.name}</span>
                        <span className="noema-count shrink-0 text-xs text-muted-foreground">
                          {p.knowledgeCount} {p.knowledgeCount === 1 ? 'item' : 'items'}
                        </span>
                      </a>
                    ))}
                  </div>
                )}
              </Widget>
            </StaggerItem>
          )}
        </Stagger>
      )}
    </div>
  )
}
