// Authenticated workspace shell — the v7 ClickUp-grade frame.
// A three-zone layout: a far-left icon rail (zone navigation, brand mark,
// upgrade CTA), a contextual sidebar whose contents change per zone, and a
// main column with a frosted-glass topbar (workspace switcher, centered
// search pill with an AI Sidebar chip, notifications, account menu).
// The whole shell runs in the warm dark "Ink & Gold" scope — html.dark is
// toggled while mounted so portaled surfaces (dialogs, toasts, palette)
// inherit the same tokens.
'use client'

import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useQuery } from '@tanstack/react-query'
import { useRouter } from '@/app/router'
import { useSessionStore } from '@/app/session-store'
import { api, jsonBody } from '@/lib/noema/client'
import { EASE, SPRING, SPRING_SOFT, ScrollProgress } from '@/components/noema/shared/motion'
import { AiSidebar, AiSidebarLauncher } from '@/components/noema/app/ai-sidebar'
import { useAiSidebar } from '@/components/noema/app/ai-sidebar-store'
import { NoemaLogo, NoemaMark } from '@/components/noema/shared/logo'
import { Button } from '@/components/ui/button'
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
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { formatDistanceToNow } from 'date-fns'
import type { LucideIcon } from 'lucide-react'
import {
  Activity,
  Bell,
  Bot,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronsUpDown,
  ClipboardList,
  FilePlus2,
  FileText,
  FolderKanban,
  Home,
  Inbox,
  LayoutGrid,
  Library,
  Loader2,
  LogOut,
  Menu,
  MessageSquare,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Plus,
  Presentation,
  Search,
  Settings,
  Shapes,
  Sparkles,
  Trash2,
  Users,
  Workflow,
  Zap,
} from 'lucide-react'

const CTX_WIDTH = 268

function timeAgo(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return formatDistanceToNow(d, { addSuffix: true })
}

function sectionTitle(path: string): string {
  if (path === '/app' || path === '/app/') return 'Home'
  if (path.startsWith('/app/tasks')) return 'Tasks'
  if (path.startsWith('/app/inbox')) return 'Inbox'
  if (path.startsWith('/app/ask')) return 'Noema AI'
  if (path.startsWith('/app/search')) return 'Search'
  if (path.startsWith('/app/chats')) return 'Chats'
  if (path.startsWith('/app/whiteboards')) return 'Whiteboards'
  if (path.startsWith('/app/forms')) return 'Forms'
  if (path.startsWith('/app/artifacts')) return 'Artifacts'
  if (path.startsWith('/app/knowledge/new')) return 'Add knowledge'
  if (path.startsWith('/app/knowledge')) return 'Knowledge library'
  if (path.startsWith('/app/graph')) return 'Knowledge graph'
  if (path.startsWith('/app/documents')) return 'Documents'
  if (path.startsWith('/app/projects')) return 'Projects'
  if (path.startsWith('/app/agents')) return 'Noema Agent'
  if (path.startsWith('/app/skills')) return 'Skills'
  if (path.startsWith('/app/activity')) return 'Activity'
  if (path.startsWith('/app/team')) return 'Team'
  if (path.startsWith('/app/integrations')) return 'Integrations'
  if (path.startsWith('/app/trash')) return 'Trash'
  if (path.startsWith('/app/settings')) return 'Settings'
  if (path.startsWith('/app/onboarding')) return 'Welcome'
  return 'Workspace'
}

// ---------------------------------------------------------------------------
// Zones — the far-left icon rail
// ---------------------------------------------------------------------------

type ZoneId = 'home' | 'knowledge' | 'chats' | 'tasks' | 'ai' | 'docs' | 'boards' | 'forms' | 'artifacts' | 'more'

interface Zone {
  id: ZoneId
  label: string
  path: string
  icon: LucideIcon
  match: (p: string) => boolean
}

const ZONES: Zone[] = [
  { id: 'home', label: 'Home', path: '/app', icon: Home, match: (p) => p === '/app' || p === '/app/' },
  { id: 'knowledge', label: 'Knowledge', path: '/app/knowledge', icon: Library, match: (p) => p.startsWith('/app/knowledge') },
  { id: 'chats', label: 'Chats', path: '/app/chats', icon: MessageSquare, match: (p) => p.startsWith('/app/chats') },
  { id: 'tasks', label: 'Tasks', path: '/app/tasks', icon: CheckSquare, match: (p) => p.startsWith('/app/tasks') },
  { id: 'ai', label: 'Noema AI', path: '/app/ask', icon: Sparkles, match: (p) => p.startsWith('/app/ask') },
  { id: 'docs', label: 'Docs', path: '/app/documents', icon: FileText, match: (p) => p.startsWith('/app/documents') },
  { id: 'boards', label: 'Boards', path: '/app/whiteboards', icon: Presentation, match: (p) => p.startsWith('/app/whiteboards') },
  { id: 'forms', label: 'Forms', path: '/app/forms', icon: ClipboardList, match: (p) => p.startsWith('/app/forms') },
  { id: 'artifacts', label: 'Artifacts', path: '/app/artifacts', icon: Shapes, match: (p) => p.startsWith('/app/artifacts') },
  { id: 'more', label: 'More', path: '/app/projects', icon: LayoutGrid, match: (p) => true },
]

function activeZone(path: string): Zone {
  return ZONES.find((z) => z.match(path)) ?? ZONES[ZONES.length - 1]
}

/** Canvas routes render full-bleed (no max-width container, no gutters). */
function isFullBleed(path: string): boolean {
  return (
    (path.startsWith('/app/whiteboards/') && path !== '/app/whiteboards') ||
    (path.startsWith('/app/chats/') && path !== '/app/chats') ||
    path.startsWith('/app/graph')
  )
}

function RailButton({
  zone,
  active,
  badge,
  onNavigate,
}: {
  zone: Zone
  active: boolean
  badge?: number
  onNavigate?: () => void
}) {
  const reduced = useReducedMotion()
  const isAi = zone.id === 'ai'
  const link = (
    <a
      href={`#${zone.path}`}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      data-active={active}
      data-badge={badge !== undefined && badge > 0 ? 'true' : undefined}
      className="noema-rail-btn group"
    >
      <span className="noema-rail-icon relative">
        {active && (
          <motion.span
            layoutId="rail-indicator"
            transition={reduced ? { duration: 0 } : SPRING}
            className="absolute inset-y-[2px] left-1 right-1 rounded-lg border border-[color-mix(in_srgb,var(--brand)_22%,transparent)] bg-[color-mix(in_srgb,var(--brand)_14%,transparent)]"
            aria-hidden="true"
          />
        )}
        {isAi ? (
          <NoemaMark size={22} className="relative" />
        ) : (
          <zone.icon className="relative h-[22px] w-[22px]" aria-hidden="true" />
        )}
      </span>
      <span className="noema-rail-label relative">{zone.label}</span>
      <span className="sr-only">{zone.label}</span>
    </a>
  )
  return link
}

// ---------------------------------------------------------------------------
// Contextual sidebar primitives
// ---------------------------------------------------------------------------

function CtxLabel({ children }: { children: React.ReactNode }) {
  return <p className="noema-side-label">{children}</p>
}

function CtxItem({
  icon: Icon,
  label,
  path,
  exact,
  badge,
  meta,
  onNavigate,
  tone,
  query,
}: {
  icon: LucideIcon
  label: string
  path: string
  exact?: boolean
  badge?: number
  meta?: string
  onNavigate?: () => void
  tone?: 'brand'
  query?: string
}) {
  const { path: current } = useRouter()
  const active = exact ? current === path : current === path || current.startsWith(`${path}/`)
  const href = query ? `${path}?${query}` : path
  return (
    <a
      href={`#${href}`}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'noema-nav-item group flex min-h-9 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[0.8125rem] transition-colors duration-150',
        active
          ? 'bg-[color-mix(in_srgb,var(--brand)_12%,transparent)] font-medium text-foreground'
          : tone === 'brand'
            ? 'text-foreground/80 hover:bg-accent/70 hover:text-foreground'
            : 'text-muted-foreground hover:bg-accent/70 hover:text-foreground'
      )}
    >
      <Icon
        className={cn(
          'h-4 w-4 shrink-0 transition-all duration-200 group-hover:scale-110',
          tone === 'brand' ? 'text-brand-text' : active ? 'text-foreground' : 'text-muted-foreground/80 group-hover:text-foreground'
        )}
        aria-hidden="true"
      />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {badge !== undefined && badge > 0 && (
        <span className="noema-count rounded-full bg-primary px-1.5 py-px text-[10px] font-semibold leading-4 text-primary-foreground">
          {badge > 99 ? '99+' : badge}
        </span>
      )}
      {meta && <span className="noema-count shrink-0 text-[10px] text-muted-foreground/70">{meta}</span>}
    </a>
  )
}

// ---------------------------------------------------------------------------
// Shell data hooks — graceful: sections simply hide while loading/failing
// ---------------------------------------------------------------------------

interface ChannelSummary {
  id: string
  name: string
}

interface RecentDocSummary {
  id: string
  title: string
  updatedAt: string
}

interface RecentBoardSummary {
  id: string
  title: string
  updatedAt: string
}

interface ConversationSummary {
  id: string
  title: string
  updatedAt: string
}

function useChannels() {
  return useQuery({
    queryKey: ['shell-channels'],
    queryFn: () => api<{ channels: ChannelSummary[] }>('/api/channels'),
    staleTime: 20_000,
    retry: 0,
  })
}

function useRecentDocs() {
  return useQuery({
    queryKey: ['shell-docs'],
    queryFn: () => api<{ documents: RecentDocSummary[] }>('/api/documents'),
    staleTime: 30_000,
    retry: 0,
    select: (d) => d.documents.slice(0, 5),
  })
}

function useRecentBoards() {
  return useQuery({
    queryKey: ['shell-boards'],
    queryFn: () => api<{ whiteboards: RecentBoardSummary[] }>('/api/whiteboards'),
    staleTime: 30_000,
    retry: 0,
    select: (d) => d.whiteboards.slice(0, 5),
  })
}

function useRecentConversations() {
  return useQuery({
    queryKey: ['shell-conversations'],
    queryFn: () => api<{ conversations: ConversationSummary[] }>('/api/conversations'),
    staleTime: 30_000,
    retry: 0,
    select: (d) => d.conversations.slice(0, 6),
  })
}

// ---------------------------------------------------------------------------
// Workspace switcher / user chip / notifications (preserved v6 logic)
// ---------------------------------------------------------------------------

function workspaceAvatarTone(type: 'personal' | 'team' | undefined): string {
  return type === 'team' ? 'bg-brand text-primary' : 'bg-primary text-primary-foreground'
}

function workspaceSubtitle(w: { type: 'personal' | 'team'; memberCount: number }): string {
  return w.type === 'team'
    ? `Team · ${w.memberCount} ${w.memberCount === 1 ? 'member' : 'members'}`
    : 'Personal'
}

function WorkspaceSwitcher({ onNewWorkspace }: { onNewWorkspace: () => void }) {
  const { session, switchWorkspace } = useSessionStore()
  const [switchingId, setSwitchingId] = useState<string | null>(null)
  const active = session?.workspaces.find((w) => w.id === session.activeWorkspaceId)
  const activeInitial = (active?.name ?? 'W').charAt(0).toUpperCase()

  const select = async (id: string) => {
    if (!session || id === session.activeWorkspaceId || switchingId) return
    setSwitchingId(id)
    try {
      await switchWorkspace(id)
    } catch {
      toast.error('Could not switch workspace. Try again.')
    } finally {
      setSwitchingId(null)
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Switch workspace"
          className="flex min-w-0 items-center gap-2 rounded-lg border border-transparent px-1.5 py-1 text-left transition-colors hover:bg-accent/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
          disabled={switchingId !== null}
        >
          <span
            className={cn(
              'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-semibold',
              workspaceAvatarTone(active?.type)
            )}
            aria-hidden="true"
          >
            {activeInitial}
          </span>
          <span className="min-w-0 flex-1 hidden sm:block">
            <span className="block max-w-[16ch] truncate text-[0.8125rem] font-medium">{active?.name ?? 'Workspace'}</span>
            <span className="block text-[11px] leading-tight text-muted-foreground">
              {active ? workspaceSubtitle(active) : 'Personal'}
            </span>
          </span>
          {switchingId ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
          ) : (
            <ChevronsUpDown className="hidden h-4 w-4 shrink-0 text-muted-foreground/70 sm:block" aria-hidden="true" />
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <p className="noema-label px-2 py-1.5">Workspaces</p>
        {(session?.workspaces ?? []).map((w) => (
          <DropdownMenuItem
            key={w.id}
            onClick={() => void select(w.id)}
            disabled={switchingId !== null}
            aria-label={`Switch to ${w.name}`}
          >
            <span
              className={cn(
                'flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold',
                workspaceAvatarTone(w.type)
              )}
              aria-hidden="true"
            >
              {w.name.charAt(0).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate">{w.name}</span>
              <span className="block text-xs text-muted-foreground">{workspaceSubtitle(w)}</span>
            </span>
            {w.id === session?.activeWorkspaceId && (
              <Check className="h-4 w-4 shrink-0 text-brand-deep" aria-hidden="true" />
            )}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onNewWorkspace}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          New team workspace…
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function UserChip({ onNavigate, compact, tooltipSide = 'bottom', align = 'end' }: {
  onNavigate?: () => void
  compact?: boolean
  tooltipSide?: 'right' | 'bottom'
  align?: 'start' | 'end'
}) {
  const { session, logout } = useSessionStore()
  const router = useRouter()
  const user = session?.user
  const name = user?.name || user?.email || 'You'

  const signOut = async () => {
    onNavigate?.()
    try {
      await logout()
    } finally {
      router.go('/')
    }
  }

  return (
    <DropdownMenu>
      {compact ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Account menu"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-medium text-white transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                style={{ backgroundColor: user?.avatarColor || 'var(--primary)' }}
              >
                {name.charAt(0).toUpperCase()}
              </button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent side={tooltipSide} sideOffset={6}>
            {name}
          </TooltipContent>
        </Tooltip>
      ) : (
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="Account menu"
            className="flex w-full items-center gap-2.5 rounded-lg border border-transparent px-2 py-2 text-left transition-colors hover:bg-accent/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-medium text-white"
              style={{ backgroundColor: user?.avatarColor || 'var(--primary)' }}
              aria-hidden="true"
            >
              {name.charAt(0).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{name}</span>
              <span className="block truncate text-xs text-muted-foreground">{user?.email}</span>
            </span>
            <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70" aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
      )}
      <DropdownMenuContent align={align} className="w-52">
        <DropdownMenuItem
          onClick={() => {
            onNavigate?.()
            router.go('/app/settings')
          }}
        >
          <Settings className="h-4 w-4" aria-hidden="true" />
          Settings
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => void signOut()}>
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function NotificationsList({ onNavigate, fill }: { onNavigate: () => void; fill?: boolean }) {
  const router = useRouter()
  const { notifications, markNotificationsRead } = useSessionStore()

  if (notifications.length === 0) {
    return (
      <div className="flex flex-col items-center gap-1.5 px-6 py-10 text-center">
        <Bell className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
        <p className="text-sm font-medium">You&apos;re all caught up</p>
        <p className="text-xs text-muted-foreground">New activity in this workspace will appear here.</p>
      </div>
    )
  }

  return (
    <div className={cn('noema-scroll overflow-y-auto', fill ? 'flex-1' : 'max-h-96')} role="list">
      {notifications.map((n) => (
        <button
          key={n.id}
          type="button"
          role="listitem"
          onClick={() => {
            void markNotificationsRead(n.id)
            if (n.link) router.go(n.link)
            onNavigate()
          }}
          className="flex w-full items-start gap-3 border-b border-border/70 px-4 py-3 text-left transition-colors last:border-b-0 hover:bg-accent/50 focus-visible:outline-none focus-visible:bg-accent/50"
        >
          <span
            className={cn(
              'mt-1.5 h-2 w-2 shrink-0 rounded-full border',
              n.read ? 'border-border bg-transparent' : 'border-primary bg-primary'
            )}
            aria-hidden="true"
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{n.title}</span>
            {n.body && (
              <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{n.body}</span>
            )}
            <span className="noema-count mt-1 block text-[11px] text-muted-foreground">{timeAgo(n.createdAt)}</span>
          </span>
        </button>
      ))}
    </div>
  )
}

function NotificationsHeader() {
  const { unread, markNotificationsRead } = useSessionStore()
  return (
    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/70 px-4 py-2.5">
      <p className="text-sm font-semibold">Notifications</p>
      {unread > 0 && (
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={() => void markNotificationsRead()}
        >
          Mark all read
        </Button>
      )}
    </div>
  )
}

function BellIcon({ unread }: { unread: number }) {
  return (
    <>
      <Bell className="h-5 w-5" aria-hidden="true" />
      {unread > 0 && (
        <>
          <span
            className="noema-breathe absolute left-0 top-0 h-2 w-2 rounded-full bg-[var(--brand)]"
            aria-hidden="true"
          />
          <span className="noema-count noema-pop absolute right-0 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-none text-primary-foreground shadow-[0_0_0_2px_var(--card)]">
            {unread > 9 ? '9+' : unread}
          </span>
        </>
      )}
    </>
  )
}

// ---------------------------------------------------------------------------
// New menu — quick create across every module
// ---------------------------------------------------------------------------

const NEW_MENU_ITEMS: { label: string; icon: LucideIcon; path: string }[] = [
  { label: 'New task', icon: CheckSquare, path: '/app/tasks?new=1' },
  { label: 'New note', icon: FilePlus2, path: '/app/knowledge/new' },
  { label: 'New document', icon: FileText, path: '/app/documents?new=1' },
  { label: 'New chat channel', icon: MessageSquare, path: '/app/chats?new=1' },
  { label: 'New whiteboard', icon: Presentation, path: '/app/whiteboards?new=1' },
  { label: 'New form', icon: ClipboardList, path: '/app/forms?new=1' },
  { label: 'New artifact', icon: Shapes, path: '/app/artifacts?new=1' },
  { label: 'Ask Noema AI', icon: Sparkles, path: '/app/ask' },
]

function NewMenu({ variant, onNavigate }: { variant: 'block' | 'rail' | 'icon'; onNavigate?: () => void }) {
  const router = useRouter()
  const go = (path: string) => {
    onNavigate?.()
    router.go(path)
  }

  const trigger =
    variant === 'block' ? (
      <Button type="button" className="noema-press h-9 w-full justify-between px-3">
        <span className="flex items-center gap-2">
          <Plus className="h-4 w-4" aria-hidden="true" />
          New
        </span>
        <ChevronDown className="h-3.5 w-3.5 text-primary-foreground/70" aria-hidden="true" />
      </Button>
    ) : (
      <Button
        type="button"
        size="icon"
        aria-label="Create new"
        className={cn('noema-press', variant === 'rail' ? 'h-9 w-9' : 'h-11 w-11')}
      >
        <Plus className={variant === 'rail' ? 'h-4 w-4' : 'h-5 w-5'} aria-hidden="true" />
      </Button>
    )

  const menu = (
    <DropdownMenuContent align={variant === 'block' ? 'start' : 'end'} className="w-56">
      {NEW_MENU_ITEMS.map((item) => (
        <DropdownMenuItem key={item.label} onClick={() => go(item.path)}>
          <item.icon className="h-4 w-4" aria-hidden="true" />
          {item.label}
        </DropdownMenuItem>
      ))}
    </DropdownMenuContent>
  )

  if (variant === 'rail') {
    return (
      <DropdownMenu>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent side="right" sideOffset={6}>
            New
          </TooltipContent>
        </Tooltip>
        {menu}
      </DropdownMenu>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      {menu}
    </DropdownMenu>
  )
}

function NewWorkspaceDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { refresh, switchWorkspace } = useSessionStore()
  const [name, setName] = useState('')
  const [creating, setCreating] = useState(false)

  const create = async () => {
    const trimmed = name.trim()
    if (!trimmed || creating) return
    setCreating(true)
    try {
      const res = await api<{ id: string }>('/api/workspaces', jsonBody({ name: trimmed, type: 'team' }))
      await refresh()
      await switchWorkspace(res.id)
      onOpenChange(false)
      setName('')
      toast.success(`Team workspace "${trimmed}" created`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not create the workspace')
    } finally {
      setCreating(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        onOpenChange(v)
        if (!v) setName('')
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New team workspace</DialogTitle>
          <DialogDescription>
            A shared space with knowledge, projects and roles for your team. You can switch between
            workspaces anytime.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="new-workspace-name">Workspace name</Label>
          <Input
            id="new-workspace-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Acme Team"
            onKeyDown={(e) => {
              if (e.key === 'Enter') void create()
            }}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void create()} disabled={!name.trim() || creating}>
            {creating && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            Create workspace
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ---------------------------------------------------------------------------
// Contextual sidebar — per-zone contents
// ---------------------------------------------------------------------------

function CtxSidebar({ zone, onNavigate }: { zone: Zone; onNavigate?: () => void }) {
  const { path } = useRouter()
  const session = useSessionStore((s) => s.session)
  const unread = session?.badges.unreadNotifications ?? 0
  const router = useRouter()
  const channels = useChannels()
  const docs = useRecentDocs()
  const boards = useRecentBoards()
  const convos = useRecentConversations()

  const go = (p: string) => {
    onNavigate?.()
    router.go(p)
  }

  const header = (
    <div className="flex shrink-0 items-center justify-between gap-1 px-2 pb-1 pt-3">
      <p className="px-1 text-sm font-semibold tracking-tight text-foreground">{zone.label}</p>
      {zone.id === 'docs' && (
        <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-[11px]" onClick={() => go('/app/documents?new=1')}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" /> New Doc
        </Button>
      )}
      {zone.id === 'boards' && (
        <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-[11px]" onClick={() => go('/app/whiteboards?new=1')}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Board
        </Button>
      )}
      {zone.id === 'forms' && (
        <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-[11px]" onClick={() => go('/app/forms?new=1')}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Form
        </Button>
      )}
      {zone.id === 'chats' && (
        <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-[11px]" onClick={() => go('/app/chats?new=1')}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Channel
        </Button>
      )}
      {zone.id === 'artifacts' && (
        <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-[11px]" onClick={() => go('/app/artifacts?ai=1')}>
          <Zap className="h-3.5 w-3.5" aria-hidden="true" /> Generate
        </Button>
      )}
    </div>
  )

  return (
    <>
      {header}
      <div className="noema-ctx-scroll noema-scroll flex flex-col gap-4">
        {zone.id === 'home' && (
          <>
            <div className="px-1">
              <NewMenu variant="block" onNavigate={onNavigate} />
            </div>
            <div className="noema-side-section">
              <CtxLabel>Today</CtxLabel>
              <CtxItem icon={Inbox} label="Inbox" path="/app/inbox" badge={unread > 0 ? unread : undefined} onNavigate={onNavigate} />
              <CtxItem icon={CheckSquare} label="My Tasks" path="/app/tasks" onNavigate={onNavigate} />
              <CtxItem icon={Activity} label="Activity" path="/app/activity" onNavigate={onNavigate} />
            </div>
            <div className="noema-side-section">
              <CtxLabel>Capture</CtxLabel>
              <CtxItem icon={Library} label="Knowledge library" path="/app/knowledge" onNavigate={onNavigate} />
              <CtxItem icon={FilePlus2} label="Add knowledge" path="/app/knowledge/new" onNavigate={onNavigate} />
            </div>
            <button
              type="button"
              onClick={() => go('/app/knowledge/new')}
              className="noema-quickadd mx-1 mt-1 text-[0.8125rem] font-medium"
            >
              <Zap className="h-4 w-4 text-brand-text" aria-hidden="true" />
              Capture something you learned today
            </button>
          </>
        )}

        {zone.id === 'knowledge' && (
          <div className="noema-side-section">
            <CtxItem icon={Library} label="All knowledge" path="/app/knowledge" onNavigate={onNavigate} />
            <CtxItem icon={FilePlus2} label="Add knowledge" path="/app/knowledge/new" onNavigate={onNavigate} />
            <CtxItem icon={Network} label="Knowledge graph" path="/app/graph" onNavigate={onNavigate} />
            <CtxItem icon={Trash2} label="Trash" path="/app/trash" onNavigate={onNavigate} />
          </div>
        )}

        {zone.id === 'chats' && (
          <>
            <div className="noema-side-section">
              <CtxItem icon={MessageSquare} label="All channels" path="/app/chats" exact onNavigate={onNavigate} />
            </div>
            <div className="noema-side-section">
              <CtxLabel>Channels</CtxLabel>
              {(channels.data?.channels ?? []).map((c) => (
                <CtxItem
                  key={c.id}
                  icon={MessageSquare}
                  label={c.name}
                  path={`/app/chats/${c.id}`}
                  onNavigate={onNavigate}
                />
              ))}
              {channels.data && channels.data.channels.length === 0 && (
                <p className="px-2.5 py-2 text-xs text-muted-foreground">No channels yet — create the first one.</p>
              )}
              {channels.isLoading && <p className="px-2.5 py-2 text-xs text-muted-foreground">Loading channels…</p>}
            </div>
            <div className="noema-side-section">
              <CtxLabel>Team</CtxLabel>
              <CtxItem icon={Users} label="Team directory" path="/app/team" onNavigate={onNavigate} />
            </div>
          </>
        )}

        {zone.id === 'tasks' && (
          <div className="noema-side-section">
            <CtxItem icon={CheckSquare} label="All Tasks" path="/app/tasks" onNavigate={onNavigate} />
            <CtxItem icon={FolderKanban} label="Projects" path="/app/projects" onNavigate={onNavigate} />
            <CtxItem icon={Inbox} label="Inbox" path="/app/inbox" badge={unread > 0 ? unread : undefined} onNavigate={onNavigate} />
          </div>
        )}

        {zone.id === 'ai' && (
          <>
            <div className="noema-side-section">
              <CtxItem icon={Sparkles} label="Ask Noema AI" path="/app/ask" tone="brand" onNavigate={onNavigate} />
              <CtxItem icon={Bot} label="Noema Agent" path="/app/agents" onNavigate={onNavigate} />
              <CtxItem icon={Shapes} label="Artifacts" path="/app/artifacts" onNavigate={onNavigate} />
              <CtxItem icon={Workflow} label="Skills" path="/app/skills" onNavigate={onNavigate} />
            </div>
            {(convos.data?.length ?? 0) > 0 && (
              <div className="noema-side-section">
                <CtxLabel>Recent chats</CtxLabel>
                {convos.data?.map((c) => (
                  <CtxItem
                    key={c.id}
                    icon={MessageSquare}
                    label={c.title || 'Untitled chat'}
                    path={`/app/ask/${c.id}`}
                    onNavigate={onNavigate}
                  />
                ))}
              </div>
            )}
          </>
        )}

        {zone.id === 'docs' && (
          <>
            <div className="noema-side-section">
              <CtxItem icon={FileText} label="All Docs" path="/app/documents" exact onNavigate={onNavigate} />
              <CtxItem icon={Plus} label="New Doc" path="/app/documents?new=1" query="new=1" onNavigate={onNavigate} />
              <CtxItem icon={FolderKanban} label="Import files" path="/app/documents?import=1" onNavigate={onNavigate} />
            </div>
            {(docs.data?.length ?? 0) > 0 && (
              <div className="noema-side-section">
                <CtxLabel>Recent Docs</CtxLabel>
                {docs.data?.map((d) => (
                  <CtxItem
                    key={d.id}
                    icon={FileText}
                    label={d.title || 'Untitled doc'}
                    path={`/app/documents/${d.id}`}
                    onNavigate={onNavigate}
                  />
                ))}
              </div>
            )}
          </>
        )}

        {zone.id === 'boards' && (
          <>
            <div className="noema-side-section">
              <CtxItem icon={Presentation} label="All Whiteboards" path="/app/whiteboards" exact onNavigate={onNavigate} />
              <CtxItem icon={Plus} label="New Whiteboard" path="/app/whiteboards?new=1" onNavigate={onNavigate} />
            </div>
            {(boards.data?.length ?? 0) > 0 && (
              <div className="noema-side-section">
                <CtxLabel>Recents</CtxLabel>
                {boards.data?.map((b) => (
                  <CtxItem
                    key={b.id}
                    icon={Presentation}
                    label={b.title || 'Untitled board'}
                    path={`/app/whiteboards/${b.id}`}
                    onNavigate={onNavigate}
                  />
                ))}
              </div>
            )}
          </>
        )}

        {zone.id === 'forms' && (
          <div className="noema-side-section">
            <CtxItem icon={ClipboardList} label="All Forms" path="/app/forms" exact onNavigate={onNavigate} />
            <CtxItem icon={Plus} label="New Form" path="/app/forms?new=1" onNavigate={onNavigate} />
          </div>
        )}

        {zone.id === 'artifacts' && (
          <div className="noema-side-section">
            <CtxItem icon={Shapes} label="All Artifacts" path="/app/artifacts" exact onNavigate={onNavigate} />
            <CtxItem icon={Plus} label="New Artifact" path="/app/artifacts?new=1" onNavigate={onNavigate} />
            <CtxItem icon={Zap} label="Generate with AI" path="/app/artifacts?ai=1" tone="brand" onNavigate={onNavigate} />
          </div>
        )}

        {zone.id === 'more' && (
          <>
            <div className="noema-side-section">
              <CtxLabel>Workspace</CtxLabel>
              <CtxItem icon={FolderKanban} label="Projects" path="/app/projects" onNavigate={onNavigate} />
              <CtxItem icon={Bot} label="Noema Agent" path="/app/agents" onNavigate={onNavigate} />
              <CtxItem icon={Network} label="Knowledge graph" path="/app/graph" onNavigate={onNavigate} />
              <CtxItem icon={Workflow} label="Skills" path="/app/skills" onNavigate={onNavigate} />
            </div>
            <div className="noema-side-section">
              <CtxLabel>Manage</CtxLabel>
              <CtxItem icon={Users} label="Team" path="/app/team" onNavigate={onNavigate} />
              <CtxItem icon={Plug} label="Integrations" path="/app/integrations" onNavigate={onNavigate} />
              <CtxItem icon={Activity} label="Activity" path="/app/activity" onNavigate={onNavigate} />
              <CtxItem icon={Settings} label="Settings" path="/app/settings" onNavigate={onNavigate} />
              <CtxItem icon={Trash2} label="Trash" path="/app/trash" onNavigate={onNavigate} />
            </div>
          </>
        )}

        {/* Zone-specific extras */}
      </div>
    </>
  )
}

// ---------------------------------------------------------------------------
// AppShell
// ---------------------------------------------------------------------------

const CTX_COLLAPSED_KEY = 'noema-ctx-collapsed'

function readCtxCollapsed(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(CTX_COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const { session, refresh, refreshNotifications, unread } = useSessionStore()
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [mobileNotifOpen, setMobileNotifOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const [newWorkspaceOpen, setNewWorkspaceOpen] = useState(false)
  const [contentScrolled, setContentScrolled] = useState(false)
  const [ctxCollapsed, setCtxCollapsed] = useState<boolean>(readCtxCollapsed)
  const aiSidebarOpen = useAiSidebar((s) => s.open)
  const mainRef = useRef<HTMLElement>(null)
  const reducedMotion = useReducedMotion()
  const toggleSidebar = () => setCtxCollapsed((c) => !c)

  // The app runs in the warm dark scope. html.dark flips the tokens for every
  // portaled surface (dialogs, sheets, toasts, palette) so the whole page
  // stays consistent. Removed when the shell unmounts (marketing is light).
  useEffect(() => {
    const root = document.documentElement
    root.classList.add('dark')
    return () => root.classList.remove('dark')
  }, [])

  useEffect(() => {
    void refreshNotifications()
  }, [refreshNotifications])

  useEffect(() => {
    const id = setInterval(() => void refresh(), 20_000)
    return () => clearInterval(id)
  }, [refresh])

  useEffect(() => {
    try {
      window.localStorage.setItem(CTX_COLLAPSED_KEY, ctxCollapsed ? '1' : '0')
    } catch {
      // Ignore storage failures.
    }
  }, [ctxCollapsed])

  const toggleAiSidebar = useAiSidebar((s) => s.toggleSidebar)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && (e.key === 'b' || e.key === 'B')) {
        e.preventDefault()
        setCtxCollapsed((c) => !c)
      }
      if ((e.metaKey || e.ctrlKey) && (e.key === 'j' || e.key === 'J')) {
        e.preventDefault()
        toggleAiSidebar()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggleAiSidebar])

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 })
  }, [router.path])

  useEffect(() => {
    const el = mainRef.current
    if (!el) return
    const onScroll = () => setContentScrolled(el.scrollTop > 4)
    onScroll()
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [session])

  if (!session) {
    return <div className="min-h-screen bg-background" />
  }

  const path = router.path
  const zone = activeZone(path)
  const title = sectionTitle(path)
  const onAskPage = path.startsWith('/app/ask')
  const fullBleed = isFullBleed(path)
  const openCommandPalette = () => window.dispatchEvent(new Event('noema:command'))

  return (
    <div className="noema-dark noema-shell bg-background text-foreground">
      {/* ---- Far-left icon rail ---- */}
      <nav aria-label="Primary" className="noema-rail hidden lg:flex">
        {/* Brand mark */}
        <a
          href="#/app"
          aria-label="Noema AI home"
          className="noema-rail-btn group !gap-1 pt-1.5 pb-2"
        >
          <span className="noema-rail-icon">
            <NoemaMark size={26} className="transition-transform duration-300 group-hover:scale-110" />
          </span>
          <span className="noema-rail-label opacity-0 transition-opacity duration-200 group-hover:opacity-100">Home</span>
        </a>

        {/* Quick create */}
        <div className="flex justify-center py-1">
          <NewMenu variant="rail" />
        </div>

        {/* Zones */}
        {ZONES.map((z) => (
          <RailButton
            key={z.id}
            zone={z}
            active={zone.id === z.id}
            badge={z.id === 'home' && unread > 0 ? unread : undefined}
          />
        ))}

        <div className="flex-1" />

        {/* Upgrade CTA */}
        <a
          href="#/pricing"
          className="noema-rail-btn group !gap-1 border-t border-border/60 pt-2.5 pb-1"
        >
          <span className="noema-rail-icon text-brand-text">
            <Zap className="h-[22px] w-[22px]" aria-hidden="true" />
          </span>
          <span className="noema-rail-label text-brand-text/80">Upgrade</span>
        </a>

        {/* Account */}
        <div className="flex justify-center pb-1 pt-1">
          <UserChip compact tooltipSide="right" align="start" />
        </div>
      </nav>

      {/* ---- Contextual sidebar ---- */}
      <AnimatePresence initial={false}>
        {!ctxCollapsed && (
          <motion.aside
            key="ctx"
            initial={reducedMotion ? false : { width: 0, opacity: 0 }}
            animate={{ width: CTX_WIDTH, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={reducedMotion ? { duration: 0 } : SPRING_SOFT}
            className="noema-ctx-sidebar hidden shrink-0 overflow-hidden lg:flex"
            aria-label={`${zone.label} navigation`}
          >
            <CtxSidebar zone={zone} />
          </motion.aside>
        )}
      </AnimatePresence>

      {/* ---- Main column ---- */}
      <div
        className={cn(
          'noema-shell-content relative transition-[padding] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]',
          aiSidebarOpen ? 'lg:pr-[468px]' : 'lg:pr-0'
        )}
      >
        <ScrollProgress containerRef={mainRef} />

        {/* ---- Topbar ---- */}
        <header
          className={cn(
            'noema-glass sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b px-2.5 transition-shadow duration-300 sm:px-4',
            contentScrolled &&
              'shadow-[0_12px_32px_-24px_color-mix(in_srgb,var(--foreground)_45%,transparent)]'
          )}
        >
          {/* Mobile navigation sheet */}
          <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
            <SheetTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-11 w-11 shrink-0 lg:hidden"
                aria-label="Open navigation menu"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="flex w-80 gap-0 p-0">
              <SheetHeader className="space-y-0 border-b border-border p-3">
                <SheetTitle className="sr-only">Navigation</SheetTitle>
                <div className="flex items-center justify-between gap-2 pb-2">
                  <a href="#/app" aria-label="Noema AI home" className="flex min-h-8 items-center">
                    <NoemaLogo size={20} variant="light" />
                  </a>
                </div>
                <WorkspaceSwitcher onNewWorkspace={() => setNewWorkspaceOpen(true)} />
              </SheetHeader>
              <div className="noema-scroll flex-1 overflow-y-auto">
                <div className="p-3 pb-0">
                  <NewMenu variant="block" onNavigate={() => setMobileNavOpen(false)} />
                </div>
                <nav className="flex flex-col gap-4 p-3" aria-label="Workspace navigation">
                  <div className="noema-side-section">
                    <CtxLabel>Zones</CtxLabel>
                    {ZONES.filter((z) => z.id !== 'more').map((z) => (
                      <CtxItem
                        key={z.id}
                        icon={z.icon}
                        label={z.id === 'ai' ? 'Noema AI' : z.label}
                        path={z.path}
                        exact={z.id === 'home'}
                        onNavigate={() => setMobileNavOpen(false)}
                        tone={z.id === 'ai' ? 'brand' : undefined}
                      />
                    ))}
                    <CtxItem icon={LayoutGrid} label="More" path="/app/projects" onNavigate={() => setMobileNavOpen(false)} />
                  </div>
                  <div className="noema-side-section">
                    <CtxLabel>Manage</CtxLabel>
                    <CtxItem icon={Users} label="Team" path="/app/team" onNavigate={() => setMobileNavOpen(false)} />
                    <CtxItem icon={Plug} label="Integrations" path="/app/integrations" onNavigate={() => setMobileNavOpen(false)} />
                    <CtxItem icon={Activity} label="Activity" path="/app/activity" onNavigate={() => setMobileNavOpen(false)} />
                    <CtxItem icon={Settings} label="Settings" path="/app/settings" onNavigate={() => setMobileNavOpen(false)} />
                    <CtxItem icon={Trash2} label="Trash" path="/app/trash" onNavigate={() => setMobileNavOpen(false)} />
                  </div>
                </nav>
              </div>
              <div className="border-t border-border p-3">
                <UserChip onNavigate={() => setMobileNavOpen(false)} />
              </div>
            </SheetContent>
          </Sheet>

          {/* Workspace switcher (desktop) */}
          <div className="hidden shrink-0 lg:block">
            <WorkspaceSwitcher onNewWorkspace={() => setNewWorkspaceOpen(true)} />
          </div>

          {/* Page context label (mobile) */}
          <p className="min-w-0 flex-1 truncate text-sm font-semibold tracking-[-0.01em] text-foreground lg:hidden">
            {title}
          </p>

          {/* Centered search pill — opens the command palette; the AI chip toggles the AI panel */}
          <div className="hidden min-w-0 flex-1 justify-center lg:flex">
            <button
              type="button"
              onClick={openCommandPalette}
              aria-label="Search (⌘K)"
              aria-haspopup="dialog"
              className="noema-searchpill noema-press"
            >
              <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
                Search tasks, docs, knowledge…
              </span>
              <span className="noema-kbd shrink-0">⌘K</span>
              <span className="noema-searchpill-divider" aria-hidden="true" />
              <span
                role="button"
                tabIndex={0}
                onClick={(e) => {
                  e.stopPropagation()
                  toggleAiSidebar()
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.stopPropagation()
                    e.preventDefault()
                    toggleAiSidebar()
                  }
                }}
                className="noema-searchpill-aichip noema-press cursor-pointer"
                aria-label="Toggle Noema AI sidebar"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                AI Sidebar
              </span>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Mobile search */}
            <Button
              variant="ghost"
              size="icon"
              className="h-11 w-11 lg:hidden"
              aria-label="Search (⌘K)"
              onClick={openCommandPalette}
            >
              <Search className="h-5 w-5" aria-hidden="true" />
            </Button>

            {/* Sidebar collapse toggle (desktop) */}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="hidden h-9 w-9 lg:inline-flex"
                  onClick={toggleSidebar}
                  aria-label={ctxCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                  aria-expanded={!ctxCollapsed}
                >
                  {ctxCollapsed ? (
                    <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">Toggle sidebar (⌘B)</TooltipContent>
            </Tooltip>

            {/* Notifications — popover on desktop, sheet on mobile */}
            <Popover open={notifOpen} onOpenChange={setNotifOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="relative hidden h-9 w-9 lg:inline-flex"
                  aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
                >
                  <BellIcon unread={unread} />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80 p-0">
                <NotificationsHeader />
                <NotificationsList onNavigate={() => setNotifOpen(false)} />
              </PopoverContent>
            </Popover>
            <Sheet open={mobileNotifOpen} onOpenChange={setMobileNotifOpen}>
              <SheetTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="relative h-11 w-11 lg:hidden"
                  aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
                >
                  <BellIcon unread={unread} />
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="flex w-full gap-0 p-0 sm:max-w-md">
                <SheetHeader className="space-y-0 p-0">
                  <SheetTitle className="sr-only">Notifications</SheetTitle>
                </SheetHeader>
                <div className="flex h-full flex-col">
                  <NotificationsHeader />
                  <NotificationsList onNavigate={() => setMobileNotifOpen(false)} fill />
                </div>
              </SheetContent>
            </Sheet>

            {/* Quick create — touch reach */}
            <span className="lg:hidden">
              <NewMenu variant="icon" />
            </span>

            {/* Persistent Noema AI panel toggle (hidden on the full Ask view) */}
            {!onAskPage && (
              <Button
                variant="ghost"
                size="icon"
                onClick={toggleAiSidebar}
                aria-label={aiSidebarOpen ? 'Close Noema AI' : 'Open Noema AI'}
                aria-pressed={aiSidebarOpen}
                className={cn('relative h-11 w-11 lg:h-9 lg:w-9', aiSidebarOpen && 'text-brand-text')}
              >
                <Sparkles className="h-5 w-5" aria-hidden="true" />
              </Button>
            )}

            {/* Account — avatar chip */}
            <span className="hidden lg:inline-flex">
              <UserChip compact tooltipSide="bottom" align="end" />
            </span>
          </div>
        </header>

        {/* ---- Scrollable content ---- */}
        <main ref={mainRef} className="noema-shell-scroll noema-scroll relative bg-background">
          <motion.div
            key={path}
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.32, ease: EASE }}
            className={cn(
              fullBleed ? 'flex min-h-full flex-col' : 'mx-auto w-full max-w-6xl px-5 py-6 sm:px-8 lg:py-8'
            )}
          >
            {children}
          </motion.div>
        </main>
      </div>

      <NewWorkspaceDialog open={newWorkspaceOpen} onOpenChange={setNewWorkspaceOpen} />

      {/* Persistent Noema AI panel — the intelligence layer across the app */}
      <AiSidebarLauncher />
      <AiSidebar />
    </div>
  )
}
