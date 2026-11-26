// Global command palette (Cmd/Ctrl+K) — ClickUp-style quick navigation and
// creation for the whole workspace. Mounted once at the app root.
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from '@/app/router'
import { useSessionStore } from '@/app/session-store'
import { api } from '@/lib/noema/client'
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command'
import {
  Bot,
  BrainCircuit,
  CheckSquare,
  ClipboardList,
  FileText,
  FolderKanban,
  Globe,
  History,
  Inbox,
  LayoutDashboard,
  Link2,
  MessageSquare,
  Network,
  PenLine,
  Plus,
  Presentation,
  Search,
  Settings,
  Shapes,
  Sparkles,
  Upload,
  Users,
  Workflow,
  Zap,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

interface SearchHit {
  itemId: string
  title: string
  contentType: string
  status: string
  snippet: string
}

interface TaskHit {
  id: string
  title: string
  status: string
}

interface Action {
  id: string
  label: string
  hint?: string
  icon: LucideIcon
  group: 'Create' | 'Go to' | 'Actions'
  run: (go: (path: string) => void) => void
}

const TYPE_ICONS: Record<string, LucideIcon> = {
  note: PenLine,
  url: Globe,
  file: Upload,
  image: FileText,
  'agent-report': Bot,
}

export function CommandPalette() {
  const { go } = useRouter()
  const session = useSessionStore((s) => s.session)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<SearchHit[]>([])
  const [taskHits, setTaskHits] = useState<TaskHit[]>([])
  const [searching, setSearching] = useState(false)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Global hotkey: Cmd/Ctrl+K toggles. Slash focuses search when not typing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen((v) => !v)
      }
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Any UI element (topbar search field, sidebar button) can open the palette
  // by dispatching: window.dispatchEvent(new Event('noema:command'))
  useEffect(() => {
    const openPalette = () => setOpen(true)
    window.addEventListener('noema:command', openPalette)
    return () => window.removeEventListener('noema:command', openPalette)
  }, [])

  // Debounced search once the user types.
  useEffect(() => {
    if (!open) return
    if (debounceRef.current) clearTimeout(debounceRef.current)
    const q = query.trim()
    if (q.length < 2) {
      setHits([])
      setTaskHits([])
      setSearching(false)
      return
    }
    setSearching(true)
    debounceRef.current = setTimeout(async () => {
      try {
        const [kRes, tRes] = await Promise.all([
          api<{ results: SearchHit[] }>(`/api/search?q=${encodeURIComponent(q)}`),
          api<{ tasks: TaskHit[] }>(`/api/tasks?q=${encodeURIComponent(q)}`).catch(() => ({
            tasks: [] as TaskHit[],
          })),
        ])
        setHits((kRes.results ?? []).slice(0, 5))
        setTaskHits((tRes.tasks ?? []).slice(0, 4))
      } catch {
        setHits([])
        setTaskHits([])
      } finally {
        setSearching(false)
      }
    }, 220)
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [query, open])

  const close = useCallback(() => {
    setOpen(false)
    setQuery('')
  }, [])

  const navigate = useCallback(
    (path: string) => {
      close()
      go(path)
    },
    [close, go]
  )

  const actions = useMemo<Action[]>(() => {
    const list: Action[] = [
      {
        id: 'new-task',
        label: 'New task',
        hint: 'Action item',
        icon: CheckSquare,
        group: 'Create',
        run: (g) => g('/app/tasks?new=1'),
      },
      {
        id: 'new-note',
        label: 'New note',
        hint: 'Knowledge',
        icon: PenLine,
        group: 'Create',
        run: (g) => g('/app/knowledge/new'),
      },
      {
        id: 'new-doc',
        label: 'New document',
        hint: 'Document',
        icon: FileText,
        group: 'Create',
        run: (g) => g('/app/documents?new=1'),
      },
      {
        id: 'new-channel',
        label: 'New chat channel',
        hint: 'Chat',
        icon: MessageSquare,
        group: 'Create',
        run: (g) => g('/app/chats?new=1'),
      },
      {
        id: 'new-whiteboard',
        label: 'New whiteboard',
        hint: 'Canvas',
        icon: Presentation,
        group: 'Create',
        run: (g) => g('/app/whiteboards?new=1'),
      },
      {
        id: 'new-form',
        label: 'New form',
        hint: 'Survey',
        icon: ClipboardList,
        group: 'Create',
        run: (g) => g('/app/forms?new=1'),
      },
      {
        id: 'new-artifact',
        label: 'Generate an artifact',
        hint: 'AI',
        icon: Zap,
        group: 'Create',
        run: (g) => g('/app/artifacts?ai=1'),
      },
      {
        id: 'ask',
        label: 'Ask Noema AI',
        hint: 'Chat',
        icon: Sparkles,
        group: 'Create',
        run: (g) => g('/app/ask'),
      },
      {
        id: 'run-agent',
        label: 'Run an agent',
        hint: 'Workflow',
        icon: Bot,
        group: 'Create',
        run: (g) => g('/app/agents'),
      },
      { id: 'go-home', label: 'Home', icon: LayoutDashboard, group: 'Go to', run: (g) => g('/app') },
      { id: 'go-tasks', label: 'Tasks', icon: CheckSquare, group: 'Go to', run: (g) => g('/app/tasks') },
      { id: 'go-knowledge', label: 'Knowledge', icon: BrainCircuit, group: 'Go to', run: (g) => g('/app/knowledge') },
      { id: 'go-chats', label: 'Chats', icon: MessageSquare, group: 'Go to', run: (g) => g('/app/chats') },
      { id: 'go-projects', label: 'Projects', icon: FolderKanban, group: 'Go to', run: (g) => g('/app/projects') },
      { id: 'go-documents', label: 'Documents', icon: FileText, group: 'Go to', run: (g) => g('/app/documents') },
      { id: 'go-whiteboards', label: 'Whiteboards', icon: Presentation, group: 'Go to', run: (g) => g('/app/whiteboards') },
      { id: 'go-forms', label: 'Forms', icon: ClipboardList, group: 'Go to', run: (g) => g('/app/forms') },
      { id: 'go-artifacts', label: 'Artifacts', icon: Shapes, group: 'Go to', run: (g) => g('/app/artifacts') },
      { id: 'go-agents', label: 'Agents', icon: Bot, group: 'Go to', run: (g) => g('/app/agents') },
      { id: 'go-graph', label: 'Graph', icon: Network, group: 'Go to', run: (g) => g('/app/graph') },
      { id: 'go-inbox', label: 'Inbox', icon: Inbox, group: 'Go to', run: (g) => g('/app/inbox') },
      { id: 'go-activity', label: 'Activity', icon: History, group: 'Go to', run: (g) => g('/app/activity') },
      { id: 'go-team', label: 'Team', icon: Users, group: 'Go to', run: (g) => g('/app/team') },
      { id: 'go-integrations', label: 'Integrations', icon: Link2, group: 'Go to', run: (g) => g('/app/integrations') },
      { id: 'go-skills', label: 'Skills', icon: Workflow, group: 'Go to', run: (g) => g('/app/skills') },
      { id: 'go-search', label: 'Advanced search', icon: Search, group: 'Go to', run: (g) => g('/app/search') },
      { id: 'go-settings', label: 'Settings', icon: Settings, group: 'Go to', run: (g) => g('/app/settings') },
      {
        id: 'go-trash',
        label: 'Trash',
        icon: Upload,
        group: 'Go to',
        run: (g) => g('/app/trash'),
      },
    ]
    return list
  }, [])

  const q = query.trim().toLowerCase()
  const filteredActions = q
    ? actions.filter((a) => a.label.toLowerCase().includes(q) || a.group.toLowerCase().includes(q))
    : actions

  const createActions = filteredActions.filter((a) => a.group === 'Create')
  const goActions = filteredActions.filter((a) => a.group === 'Go to')
  const hasQuery = q.length >= 2

  if (!session) return null

  return (
    <CommandDialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (!o) setQuery('')
      }}
      title="Noema AI command bar"
      description="Search and run commands"
    >
      <CommandInput
        placeholder="Search knowledge, tasks, or type a command…"
        value={query}
        onValueChange={setQuery}
      />
      <CommandList className="noema-scroll">
        {searching && hasQuery && (
          <p className="noema-label px-3 py-2">Searching…</p>
        )}
        {hasQuery && hits.length === 0 && taskHits.length === 0 && !searching && createActions.length === 0 && (
          <CommandEmpty>No results for “{query.trim()}”.</CommandEmpty>
        )}

        {taskHits.length > 0 && (
          <CommandGroup heading="Tasks">
            {taskHits.map((t) => (
              <CommandItem
                key={`t-${t.id}`}
                value={`task ${t.title}`}
                onSelect={() => navigate(`/app/tasks?focus=${t.id}`)}
              >
                <CheckSquare className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <span className="max-w-[420px] truncate">{t.title}</span>
                {t.status === 'done' && (
                  <span className="ml-auto text-[10px] font-medium uppercase tracking-wide text-[color:var(--success)]">
                    done
                  </span>
                )}
              </CommandItem>
            ))}
          </CommandGroup>
        )}

        {hits.length > 0 && (
          <CommandGroup heading="Knowledge">
            {hits.map((h) => {
              const Icon = TYPE_ICONS[h.contentType] ?? Search
              return (
                <CommandItem
                  key={h.itemId}
                  value={`knowledge ${h.title} ${h.snippet}`}
                  onSelect={() => navigate(`/app/knowledge/${h.itemId}`)}
                >
                  <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="truncate font-medium">{h.title}</p>
                    <p className="truncate text-xs text-muted-foreground">{h.snippet}</p>
                  </div>
                </CommandItem>
              )
            })}
          </CommandGroup>
        )}

        {createActions.length > 0 && (
          <>
            {(taskHits.length > 0 || hits.length > 0) && <CommandSeparator />}
            <CommandGroup heading="Create">
              {createActions.map((a) => (
                <CommandItem
                  key={a.id}
                  value={`${a.group} ${a.label}`}
                  onSelect={() => a.run(navigate)}
                >
                  <span className="flex h-5 w-5 items-center justify-center rounded-md bg-[color-mix(in_srgb,var(--brand)_16%,transparent)]">
                    <Plus className="h-3 w-3 text-brand-text" aria-hidden="true" />
                  </span>
                  {a.label}
                  {a.hint && <span className="ml-auto text-xs text-muted-foreground">{a.hint}</span>}
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {goActions.length > 0 && (
          <CommandGroup heading="Go to">
            {goActions.map((a) => (
              <CommandItem key={a.id} value={`${a.group} ${a.label}`} onSelect={() => a.run(navigate)}>
                <a.icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                {a.label}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
      <div className="flex items-center justify-between border-t border-border px-3 py-2">
        <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <Workflow className="h-3 w-3" aria-hidden="true" />
          Noema AI command bar
        </p>
        <p className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <span className="noema-kbd">↑↓</span> navigate
          <span className="noema-kbd">↵</span> select
          <span className="noema-kbd">esc</span> close
        </p>
      </div>
    </CommandDialog>
  )
}
