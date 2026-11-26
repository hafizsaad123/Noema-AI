// Ask Noema AI — the flagship fully-agentic chat view. Grounded Q&A over
// workspace knowledge with citations, feedback, save-to-knowledge and agent
// delegation. The composer's "/" palette lists SKILLS ONLY (saved prompt
// presets that tune AI behavior) — everything else goes straight to the
// agentic pipeline, which can create notes, projects and documents subject
// to the user's access mode (none / permission / full).
//
// v4 "Ink & Gold": ink user bubbles on porcelain, white answer cards with
// gold citation chips, a frosted-glass composer with a gold send button, and
// a floating glass dock so messages scroll under the composer.
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { formatDistanceToNow } from 'date-fns'
import { toast } from 'sonner'
import {
  ArrowUp,
  BookmarkPlus,
  Bot,
  Cable,
  CheckCircle2,
  Copy,
  FolderPlus,
  Info,
  Loader2,
  MessageSquarePlus,
  MoreHorizontal,
  NotebookPen,
  PanelLeft,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
  Zap,
} from 'lucide-react'

import { useRouter } from '@/app/router'
import { useSessionStore } from '@/app/session-store'
import { api, apiStream, jsonBody, ApiError } from '@/lib/noema/client'
import { NoemaAiMark, NoemaMascot } from '@/components/noema/shared/logo'
import { AnswerMarkdown } from '@/components/noema/shared/answer-markdown'
import { TYPE_LABELS, ContentTypeIcon } from '@/components/noema/shared/status'
import { EmptyState, ErrorNote, LoadingRows } from '@/components/noema/shared/states'
import { FadeIn, Stagger, StaggerItem, Typewriter } from '@/components/noema/shared/motion'
import type {
  ConversationSummary,
  McpServerData,
  MessageData,
  ProjectSummary,
  SkillData,
} from '@/components/noema/shared/types'
import { SKILL_COLORS, skillIcon } from '@/components/noema/app/skills'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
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
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

interface ConversationDetail {
  conversation: {
    id: string
    title: string
    projectId: string | null
    project: { id: string; name: string; color: string } | null
  }
  messages: MessageData[]
}

const SUGGESTIONS = [
  { icon: Sparkles, label: 'Summarize my recent notes' },
  { icon: NotebookPen, label: 'Save a note: coffee with Maya — follow up Friday' },
  { icon: FolderPlus, label: 'Set up a project for the website relaunch' },
  { icon: Search, label: 'What are the open questions in my projects?' },
]

/** Composer placeholder — cycles like a live prompt (reduced motion: first phrase). */
const COMPOSER_PLACEHOLDERS = [
  'Ask anything, or type / for skills…',
  'What are the open questions in my projects?',
  'Summarize my recent notes',
]

/* ---------------------------------------------------------------------------
 * Noema AI access modes — mirrored from lib/noema/agent-actions (server truth).
 * ------------------------------------------------------------------------- */

type AiAccessMode = 'none' | 'permission' | 'full'

const ACCESS_MODES: {
  value: AiAccessMode
  icon: typeof ShieldOff
  title: string
  short: string
  description: string
}[] = [
  {
    value: 'none',
    icon: ShieldOff,
    title: 'No actions',
    short: 'Read-only',
    description: 'Answers and drafts only — never creates or changes anything.',
  },
  {
    value: 'permission',
    icon: ShieldCheck,
    title: 'Actions with permission',
    short: 'Ask first',
    description: 'Proposes notes, projects and documents — you approve each one.',
  },
  {
    value: 'full',
    icon: Zap,
    title: 'Full permission',
    short: 'Full access',
    description: 'Creates notes, projects and documents immediately as you ask.',
  },
]

function accessModeMeta(mode: AiAccessMode) {
  return ACCESS_MODES.find((m) => m.value === mode) ?? ACCESS_MODES[1]
}

function timeAgo(iso: string): string {
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true })
  } catch {
    return ''
  }
}

function greetingForHour(hour: number): string {
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

export function AskView() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const session = useSessionStore((s) => s.session)
  const refreshSession = useSessionStore((s) => s.refresh)
  const activeWorkspaceId = session?.activeWorkspaceId

  // Agentic access mode — server-persisted preference with optimistic local UI.
  const accessMode: AiAccessMode = session?.user?.preferences?.aiAccessMode ?? 'permission'
  const [modeBusy, setModeBusy] = useState(false)
  const changeAccessMode = useCallback(
    async (mode: AiAccessMode) => {
      if (mode === accessMode || modeBusy) return
      setModeBusy(true)
      // Optimistic — the session refresh confirms (or reverts) from the server.
      useSessionStore.setState((s) =>
        s.session?.user?.preferences
          ? {
              session: {
                ...s.session,
                user: {
                  ...s.session.user,
                  preferences: { ...s.session.user.preferences, aiAccessMode: mode },
                },
              },
            }
          : s
      )
      try {
        await api('/api/settings/preferences', {
          method: 'PATCH',
          body: JSON.stringify({ aiAccessMode: mode }),
        })
        await refreshSession()
        toast.success(`Noema AI access: ${accessModeMeta(mode).title.toLowerCase()}`)
      } catch (err) {
        await refreshSession()
        toast.error(err instanceof ApiError ? err.message : 'Could not save the access mode.')
      } finally {
        setModeBusy(false)
      }
    },
    [accessMode, modeBusy, refreshSession]
  )

  // One-time initialization from URL query params.
  const [activeId, setActiveId] = useState<string | null>(() => router.query.get('c'))
  const [scope, setScope] = useState<string>(() => router.query.get('project') ?? 'all')
  const [itemId, setItemId] = useState<string | null>(() => router.query.get('item'))

  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const [feedbackBusy, setFeedbackBusy] = useState<string | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [renameTarget, setRenameTarget] = useState<ConversationSummary | null>(null)
  const [renameTitle, setRenameTitle] = useState('')
  const [renameSaving, setRenameSaving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<ConversationSummary | null>(null)
  const [deleting, setDeleting] = useState(false)

  // Active skill tunes the AI's behavior for the next answers.
  const [activeSkill, setActiveSkill] = useState<SkillData | null>(null)

  // Slash-command palette state.
  const [slashOpen, setSlashOpen] = useState(false)
  const [slashIndex, setSlashIndex] = useState(0)
  const slashDismissedFor = useRef<string | null>(null)

  const scrollRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const autoSendDone = useRef(false)

  // Conversations are workspace-scoped. When the user switches workspaces,
  // drop the open conversation so the next send can't reference a stale id.
  const workspaceRef = useRef(activeWorkspaceId)
  useEffect(() => {
    if (workspaceRef.current !== activeWorkspaceId) {
      workspaceRef.current = activeWorkspaceId
      setActiveId(null)
      setItemId(null)
      setSendError(null)
    }
  }, [activeWorkspaceId])

  const conversationsQuery = useQuery({
    queryKey: ['noema-conversations'],
    queryFn: () => api<{ conversations: ConversationSummary[] }>('/api/conversations'),
    refetchInterval: 15_000,
  })

  const projectsQuery = useQuery({
    queryKey: ['noema-projects'],
    queryFn: () => api<{ projects: ProjectSummary[] }>('/api/projects'),
  })

  const skillsQuery = useQuery({
    queryKey: ['noema-skills'],
    queryFn: () => api<{ skills: SkillData[] }>('/api/skills'),
  })

  const conversationQuery = useQuery({
    queryKey: ['noema-conversation', activeId],
    queryFn: () => api<ConversationDetail>(`/api/conversations/${activeId}`),
    enabled: !!activeId,
  })

  // Connected MCP servers — surfaced as an affordance in the composer and
  // described to the model as context by the ask pipeline.
  const mcpQuery = useQuery({
    queryKey: ['noema-mcp'],
    queryFn: () => api<{ servers: McpServerData[] }>('/api/mcp'),
  })
  const liveMcpServers = useMemo(
    () => (mcpQuery.data?.servers ?? []).filter((s) => s.enabled && s.status === 'connected'),
    [mcpQuery.data]
  )

  const messages: MessageData[] = conversationQuery.data?.messages ?? []
  const skills = useMemo(
    () => (skillsQuery.data?.skills ?? []).filter((s) => s.enabled),
    [skillsQuery.data]
  )

  // -- Slash palette: SKILLS ONLY ----------------------------------------------
  // "/" is reserved for skills — saved prompt presets. Everything else the
  // user types goes directly to the agentic pipeline.

  const slashQuery = useMemo(() => {
    if (!input.startsWith('/')) return null
    const rest = input.slice(1)
    if (rest.includes(' ')) return null
    return rest.toLowerCase()
  }, [input])

  const slashItems = useMemo(() => {
    if (slashQuery === null) return []
    const q = slashQuery
    return skills
      .filter((s) => !q || s.slug.startsWith(q) || s.name.toLowerCase().includes(q))
      .map((s) => ({
        id: `skill-${s.id}`,
        skill: s,
      }))
  }, [slashQuery, skills])

  // Open the palette while the user is typing a "/" prefix (not after a space).
  useEffect(() => {
    if (slashQuery !== null && slashDismissedFor.current !== input) {
      setSlashOpen(true)
      setSlashIndex(0)
    }
    if (slashQuery === null) {
      setSlashOpen(false)
    }
  }, [slashQuery, input])

  const selectSlashItem = useCallback(
    (item: (typeof slashItems)[number]) => {
      setSlashOpen(false)
      slashDismissedFor.current = input
      setActiveSkill(item.skill)
      setInput('')
      textareaRef.current?.focus()
    },
    [input]
  )

  // -- Sending -----------------------------------------------------------------

  // Streaming answer state — tokens arrive progressively from the server.
  const [streamingText, setStreamingText] = useState<string | null>(null)
  const [streamStatus, setStreamStatus] = useState<string | null>(null)

  const sendQuestion = useCallback(
    async (questionText: string) => {
      const question = questionText.trim()
      if (!question || sending) return
      setSending(true)
      setSendError(null)
      setInput('')
      setStreamingText(null)
      setStreamStatus(null)

      const currentId = activeId
      const skillId = activeSkill?.id ?? null
      // Optimistically show the user message in the active conversation.
      if (currentId) {
        queryClient.setQueryData<ConversationDetail>(['noema-conversation', currentId], (prev) =>
          prev
            ? {
                ...prev,
                messages: [
                  ...prev.messages,
                  {
                    id: 'optimistic-user',
                    role: 'user' as const,
                    content: question,
                    citations: [],
                    grounded: true,
                    feedback: null,
                    action: null,
                    createdAt: new Date().toISOString(),
                  },
                ],
              }
            : prev
        )
      }

      // Merge the final assistant reply into the conversation cache.
      const mergeAnswer = (conversationId: string, message: MessageData) => {
        queryClient.setQueryData<ConversationDetail>(['noema-conversation', conversationId], (prev) => {
          const prior = (prev?.messages ?? []).filter((m) => m.id !== 'optimistic-user')
          const userMessage: MessageData = {
            id: `local-user-${message.id}`,
            role: 'user',
            content: question,
            citations: [],
            grounded: true,
            feedback: null,
            action: null,
            createdAt: new Date().toISOString(),
          }
          return {
            conversation:
              prev?.conversation ?? {
                id: conversationId,
                title: question.slice(0, 80),
                projectId: scope !== 'all' ? scope : null,
                project: null,
              },
            messages: [...prior, userMessage, message],
          }
        })
      }

      const rollback = () => {
        if (currentId) {
          queryClient.setQueryData<ConversationDetail>(['noema-conversation', currentId], (prev) =>
            prev ? { ...prev, messages: prev.messages.filter((m) => m.id !== 'optimistic-user') } : prev
          )
        }
        setInput(question)
      }

      try {
        let conversationId = currentId
        let sawMeta = false
        let sawTokens = false
        let finalMessage: MessageData | null = null
        let streamError: string | null = null

        try {
          await apiStream(
            '/api/ask',
            {
              question,
              conversationId: currentId ?? undefined,
              projectId: scope !== 'all' ? scope : undefined,
              itemId: itemId ?? undefined,
              skillId,
              stream: true,
            },
            {
              onMeta: (id) => {
                sawMeta = true
                if (!conversationId) {
                  conversationId = id
                  // Prime the cache so the streamed answer has a home.
                  queryClient.setQueryData<ConversationDetail>(['noema-conversation', id], {
                    conversation: {
                      id,
                      title: question.slice(0, 80),
                      projectId: scope !== 'all' ? scope : null,
                      project: null,
                    },
                    messages: [
                      {
                        id: 'optimistic-user',
                        role: 'user' as const,
                        content: question,
                        citations: [],
                        grounded: true,
                        feedback: null,
                        action: null,
                        createdAt: new Date().toISOString(),
                      },
                    ],
                  })
                  setActiveId(id)
                  router.go(`/app/ask?c=${id}`, { replace: true })
                }
              },
              onStatus: (text) => setStreamStatus(text),
              onToken: (delta) => {
                sawTokens = true
                setStreamingText((prev) => (prev ?? '') + delta)
              },
              onDone: (message) => {
                finalMessage = message as MessageData
              },
              onError: (message) => {
                streamError = message
              },
            }
          )
        } catch (streamErr) {
          // The server accepted the request (meta seen) — never re-send it.
          if (!sawMeta) throw streamErr
          streamError = streamErr instanceof Error ? streamErr.message : 'The connection was interrupted.'
        }

        if (streamError && !finalMessage) {
          if (sawTokens && conversationId) {
            // The server may have finished the answer after the connection
            // dropped — refetch before giving up.
            await queryClient.invalidateQueries({ queryKey: ['noema-conversation', conversationId] })
            const recovered = queryClient.getQueryData<ConversationDetail>([
              'noema-conversation',
              conversationId,
            ])
            const last = recovered?.messages?.[recovered.messages.length - 1]
            if (last && last.role === 'assistant' && last.content.trim()) {
              setStreamingText(null)
              return
            }
          }
          throw new Error(streamError)
        }

        if (!finalMessage) {
          // Stream ended without a done event — recover from the server.
          if (conversationId) {
            await queryClient.invalidateQueries({ queryKey: ['noema-conversation', conversationId] })
          }
          return
        }

        const answer: MessageData = finalMessage
        const targetId = conversationId ?? currentId
        if (!targetId) return
        mergeAnswer(targetId, answer)
        if (targetId !== currentId) {
          setActiveId(targetId)
        }
        // Keep the URL shareable without remounting the view.
        router.go(`/app/ask?c=${targetId}`, { replace: true })
        void queryClient.invalidateQueries({ queryKey: ['noema-conversations'] })
        if (skillId) {
          void queryClient.invalidateQueries({ queryKey: ['noema-skills'] })
        }
      } catch (err) {
        // Roll back the optimistic message and preserve the typed input.
        rollback()
        if (err instanceof ApiError && err.status === 429) {
          setSendError('You are asking questions very quickly — wait a few seconds and try again.')
        } else {
          setSendError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.')
        }
      } finally {
        setSending(false)
        setStreamingText(null)
        setStreamStatus(null)
      }
    },
    [activeId, activeSkill, itemId, queryClient, router, scope, sending]
  )

  /** Submit — everything goes straight to the agentic pipeline. "/" is
   * reserved for skills (handled by the palette above). */
  const submitComposer = useCallback(async () => {
    if (slashOpen && slashItems.length > 0) {
      selectSlashItem(slashItems[Math.min(slashIndex, slashItems.length - 1)])
      return
    }
    const text = input.trim()
    if (!text) return
    await sendQuestion(text)
  }, [input, selectSlashItem, sendQuestion, slashIndex, slashItems, slashOpen])

  // Auto-send when arriving with ?q= (e.g. from global search).
  useEffect(() => {
    if (autoSendDone.current) return
    autoSendDone.current = true
    const q = router.query.get('q')
    if (q && q.trim() && !activeId) {
      void sendQuestion(q)
    }
  }, [])

  // Auto-scroll to the latest message / streaming answer.
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length, sending, activeId, streamingText])

  // Auto-grow the composer (rows 1–8).
  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = `${Math.min(el.scrollHeight, 208)}px`
  }, [input])

  // -- Conversation actions ------------------------------------------------------

  function startNewConversation() {
    setActiveId(null)
    setSendError(null)
    setSheetOpen(false)
    router.go('/app/ask')
  }

  const openConversation = (id: string) => {
    setActiveId(id)
    setSheetOpen(false)
    router.go(`/app/ask?c=${id}`, { replace: true })
  }

  const submitRename = async () => {
    if (!renameTarget || !renameTitle.trim()) return
    setRenameSaving(true)
    try {
      await api(`/api/conversations/${renameTarget.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: renameTitle.trim() }),
      })
      setRenameTarget(null)
      void queryClient.invalidateQueries({ queryKey: ['noema-conversations'] })
      if (renameTarget.id === activeId) {
        void queryClient.invalidateQueries({ queryKey: ['noema-conversation', activeId] })
      }
      toast.success('Conversation renamed')
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not rename the conversation.')
    } finally {
      setRenameSaving(false)
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    try {
      await api(`/api/conversations/${deleteTarget.id}`, { method: 'DELETE' })
      if (deleteTarget.id === activeId) {
        setActiveId(null)
        router.go('/app/ask')
      }
      setDeleteTarget(null)
      void queryClient.invalidateQueries({ queryKey: ['noema-conversations'] })
      toast.success('Conversation deleted')
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not delete the conversation.')
    } finally {
      setDeleting(false)
    }
  }

  // -- Message actions ------------------------------------------------------------

  const sendFeedback = async (message: MessageData, feedback: 'helpful' | 'unhelpful') => {
    if (!activeId || feedbackBusy) return
    const previous = message.feedback
    setFeedbackBusy(message.id)
    queryClient.setQueryData<ConversationDetail>(['noema-conversation', activeId], (prev) =>
      prev
        ? {
            ...prev,
            messages: prev.messages.map((m) => (m.id === message.id ? { ...m, feedback } : m)),
          }
        : prev
    )
    try {
      await api(`/api/messages/${message.id}/feedback`, jsonBody({ feedback }))
    } catch {
      queryClient.setQueryData<ConversationDetail>(['noema-conversation', activeId], (prev) =>
        prev
          ? {
              ...prev,
              messages: prev.messages.map((m) =>
                m.id === message.id ? { ...m, feedback: previous } : m
              ),
            }
          : prev
      )
      toast.error('Could not save feedback.')
    } finally {
      setFeedbackBusy(null)
    }
  }

  const copyMessage = async (message: MessageData) => {
    try {
      await navigator.clipboard.writeText(message.content)
      toast('Copied')
    } catch {
      toast.error('Could not copy to clipboard.')
    }
  }

  const saveToKnowledge = async (message: MessageData) => {
    if (!activeId) return
    try {
      const res = await api<{ id: string }>(`/api/conversations/${activeId}/save`, jsonBody({ messageId: message.id }))
      // The new item should appear immediately in knowledge + overview surfaces.
      void queryClient.invalidateQueries({ queryKey: ['knowledge'] })
      void queryClient.invalidateQueries({ queryKey: ['overview'] })
      toast.success('Saved to knowledge library', {
        action: { label: 'View', onClick: () => router.go(`/app/knowledge/${res.id}`) },
      })
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not save this answer.')
    }
  }

  const delegateToAgent = (message: MessageData) => {
    // Use the user question this answer replied to, when available.
    let question: string | null = null
    const idx = messages.findIndex((m) => m.id === message.id)
    for (let i = idx - 1; i >= 0; i--) {
      if (messages[i].role === 'user') {
        question = messages[i].content
        break
      }
    }
    const text = question ?? message.content
    router.go(`/app/agents?request=${encodeURIComponent(text)}`)
  }

  const projects = projectsQuery.data?.projects ?? []
  const conversations = conversationsQuery.data?.conversations ?? []

  // -- Composer ----------------------------------------------------------------

  const composerNode = (
    <div className="relative">
      {/* Slash palette — skills only */}
      {slashOpen && (
        <div
          role="listbox"
          aria-label="Skills"
          className="noema-rise noema-shadow-pop absolute bottom-full left-0 right-0 z-20 mb-2 overflow-hidden rounded-xl border border-border bg-popover"
        >
          <div className="noema-scroll max-h-72 overflow-y-auto p-1.5">
            <p className="noema-label px-2.5 pb-1 pt-2">Skills</p>
            {slashItems.length === 0 ? (
              <div className="px-2.5 pb-2 pt-1">
                <p className="text-sm text-muted-foreground">
                  {skills.length === 0
                    ? 'No skills yet — create one to give Noema AI reusable instructions.'
                    : 'No skills match your search.'}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSlashOpen(false)
                    router.go('/app/skills')
                  }}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-accent px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent/70"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {skills.length === 0 ? 'Create your first skill' : 'Manage skills'}
                </button>
              </div>
            ) : (
              slashItems.map((item, index) => (
                <button
                  key={item.id}
                  role="option"
                  aria-selected={index === slashIndex}
                  type="button"
                  onClick={() => selectSlashItem(item)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors',
                    index === slashIndex
                      ? 'bg-brand/15 text-foreground'
                      : 'hover:bg-accent/60'
                  )}
                >
                  <span
                    className={cn(
                      'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border',
                      SKILL_COLORS[item.skill.color ?? 'blue'] ?? SKILL_COLORS.blue
                    )}
                  >
                    {(() => {
                      const Icon = skillIcon(item.skill.icon)
                      return <Icon className="h-4 w-4" aria-hidden="true" />
                    })()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium">{item.skill.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {item.skill.description}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                      {item.skill.usageCount > 0 ? `${item.skill.usageCount}× used` : 'skill'}
                    </span>
                    <kbd className="noema-kbd">/{item.skill.slug}</kbd>
                  </span>
                </button>
              ))
            )}
          </div>
          <div className="flex items-center gap-3 border-t border-border bg-muted/40 px-3 py-1.5 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1">
              <kbd className="noema-kbd h-5 min-w-5 px-1">↑↓</kbd>
              navigate
            </span>
            <span className="flex items-center gap-1">
              <kbd className="noema-kbd h-5 min-w-5 px-1">↵</kbd>
              use skill
            </span>
            <span className="flex items-center gap-1">
              <kbd className="noema-kbd h-5 min-w-5 px-1">esc</kbd>
              close
            </span>
          </div>
        </div>
      )}

      <form
        className="noema-topline noema-glass noema-shadow-lift rounded-2xl border p-2"
        onSubmit={(e) => {
          e.preventDefault()
          void submitComposer()
        }}
      >
        {/* Input surface — a quiet inset with the v5 gold field glow on
            focus. The active skill rides inside it like an attachment chip. */}
        <div className="noema-inset noema-field flex flex-col gap-1 p-1.5">
          {activeSkill && (
            <div className="flex items-center gap-2 px-1 pt-0.5">
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium',
                  SKILL_COLORS[activeSkill.color ?? 'blue'] ?? SKILL_COLORS.blue
                )}
              >
                {(() => {
                  const Icon = skillIcon(activeSkill.icon)
                  return <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                })()}
                {activeSkill.name}
                <button
                  type="button"
                  aria-label={`Remove ${activeSkill.name} skill`}
                  onClick={() => setActiveSkill(null)}
                  className="ml-0.5 rounded-full p-0.5 transition-colors hover:bg-foreground/10"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </span>
              <span className="text-xs text-muted-foreground">Applied to your next answers</span>
            </div>
          )}

          <div className="relative">
            <Textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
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
                  if (e.key === 'Escape') {
                    e.preventDefault()
                    setSlashOpen(false)
                    slashDismissedFor.current = input
                    return
                  }
                  if (e.key === 'Tab') {
                    e.preventDefault()
                    selectSlashItem(slashItems[Math.min(slashIndex, slashItems.length - 1)])
                    return
                  }
                }
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  void submitComposer()
                }
              }}
              rows={1}
              placeholder=""
              aria-label="Ask Noema AI"
              className="min-h-11 max-h-[208px] resize-none border-0 bg-transparent px-2.5 py-2.5 text-[15px] leading-relaxed shadow-none placeholder:text-muted-foreground focus-visible:ring-0 focus-visible:ring-offset-0 dark:bg-transparent"
            />
            {/* Typewriter placeholder — three example questions cycle with a
                blinking gold caret while the composer is empty. */}
            {!input && (
              <span
                className="pointer-events-none absolute left-2.5 top-2.5 text-[15px] leading-relaxed text-muted-foreground"
                aria-hidden="true"
              >
                <Typewriter phrases={COMPOSER_PLACEHOLDERS} />
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 px-0.5 pb-0.5 pt-2">
          {/* Noema AI access mode — persisted preference */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                disabled={modeBusy}
                aria-label={`Noema AI access: ${accessModeMeta(accessMode).title}. Change it.`}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-60"
              >
                {modeBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  (() => {
                    const ModeIcon = accessModeMeta(accessMode).icon
                    return (
                      <ModeIcon
                        className={cn(
                          'h-3.5 w-3.5',
                          accessMode === 'full' && 'text-amber-600 dark:text-amber-400',
                          accessMode === 'permission' && 'text-[#0E7A4B] ',
                          accessMode === 'none' && 'text-muted-foreground'
                        )}
                        aria-hidden="true"
                      />
                    )
                  })()
                )}
                <span className="hidden sm:inline">{accessModeMeta(accessMode).short}</span>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-72">
              <p className="noema-label px-2 py-1.5">Noema AI access</p>
              {ACCESS_MODES.map((mode) => {
                const active = accessMode === mode.value
                return (
                  <DropdownMenuItem
                    key={mode.value}
                    disabled={modeBusy}
                    aria-checked={active}
                    className="items-start gap-2.5 py-2.5"
                    onClick={() => void changeAccessMode(mode.value)}
                  >
                    <span
                      className={cn(
                        'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border',
                        active ? 'border-primary/30 bg-primary/10 text-brand-text' : 'bg-accent text-muted-foreground'
                      )}
                    >
                      <mode.icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{mode.title}</span>
                      <span className="block text-xs leading-relaxed text-muted-foreground">
                        {mode.description}
                      </span>
                    </span>
                    {active && <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-brand-text" aria-hidden="true" />}
                  </DropdownMenuItem>
                )
              })}
            </DropdownMenuContent>
          </DropdownMenu>
          <Select value={scope} onValueChange={setScope}>
            <SelectTrigger
              size="sm"
              className="h-8 w-[132px] gap-1.5 rounded-lg border-0 bg-transparent px-2 text-xs text-muted-foreground shadow-none hover:text-foreground focus:ring-0 sm:w-[190px]"
              aria-label="Question scope"
            >
              <SelectValue placeholder="All knowledge" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All knowledge</SelectItem>
              {projects.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  Project · {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="hidden items-center gap-1.5 text-xs text-muted-foreground lg:flex">
            <kbd className="noema-kbd">/</kbd>
            skills
          </p>
          {liveMcpServers.length > 0 && (
            <button
              type="button"
              onClick={() => router.go('/app/integrations')}
              className="hidden items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground xl:flex"
              title={`${liveMcpServers.length} MCP ${liveMcpServers.length === 1 ? 'server is' : 'servers are'} connected — Noema AI receives them as context`}
            >
              <Cable className="h-3 w-3" aria-hidden="true" />
              MCP · {liveMcpServers.length}
            </button>
          )}
          <button
            type="submit"
            disabled={sending || !input.trim()}
            aria-label="Send question"
            className="btn-3d noema-press noema-ripple ml-auto h-11 w-11 shrink-0"
          >
            {sending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <ArrowUp className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
            )}
          </button>
        </div>
      </form>
    </div>
  )

  // -- Sidebar -------------------------------------------------------------------

  const sidebarContent = (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <Button
        className="w-full justify-start gap-2 rounded-xl"
        onClick={startNewConversation}
      >
        <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
        New conversation
      </Button>
      {conversationsQuery.isLoading ? (
        <LoadingRows rows={5} />
      ) : conversationsQuery.isError ? (
        <ErrorNote
          message="Could not load your conversations."
          onRetry={() => void conversationsQuery.refetch()}
        />
      ) : conversations.length === 0 ? (
        <p className="px-1 py-6 text-center text-sm text-muted-foreground">
          No conversations yet. Ask your first question.
        </p>
      ) : (
        <ul className="noema-scroll -mr-1 flex-1 space-y-1 overflow-y-auto pr-1">
          {conversations.map((c) => (
            <li key={c.id}>
              <div
                className={cn(
                  'group relative flex items-center gap-1 rounded-xl border pr-1 transition-colors',
                  activeId === c.id
                    ? 'border-border bg-card noema-shadow-soft'
                    : 'border-transparent hover:bg-accent/60'
                )}
              >
                {activeId === c.id && (
                  <span
                    className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-full bg-brand"
                    aria-hidden="true"
                  />
                )}
                <button
                  type="button"
                  onClick={() => openConversation(c.id)}
                  className="min-w-0 flex-1 rounded-xl px-3 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text"
                  aria-current={activeId === c.id ? 'true' : undefined}
                >
                  <span className="block truncate text-sm font-medium">{c.title}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    {c.project && (
                      <span className="inline-flex max-w-[120px] items-center gap-1 rounded-full border border-border/60 bg-muted px-1.5 py-0.5">
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: c.project.color }}
                          aria-hidden="true"
                        />
                        <span className="truncate">{c.project.name}</span>
                      </span>
                    )}
                    <span className="noema-count">{timeAgo(c.updatedAt)}</span>
                  </span>
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 shrink-0 text-muted-foreground opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 md:opacity-0 md:group-hover:opacity-100"
                      aria-label={`Options for ${c.title}`}
                    >
                      <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-40">
                    <DropdownMenuItem
                      onClick={() => {
                        setRenameTarget(c)
                        setRenameTitle(c.title)
                      }}
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" /> Rename
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      onClick={() => setDeleteTarget(c)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" /> Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )

  const firstName = (session?.user?.name ?? '').trim().split(/\s+/)[0] || 'there'
  const greeting = greetingForHour(new Date().getHours())

  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[264px_1fr] lg:items-start lg:gap-5">
      {/* Desktop sidebar */}
      <aside
        className="hidden lg:flex lg:h-[calc(100dvh-6.75rem)] lg:flex-col"
        aria-label="Conversations"
      >
        <p className="noema-label mb-3 px-1">Conversations</p>
        {sidebarContent}
      </aside>

      {/* Main chat surface — one floating panel */}
      <section className="noema-panel relative flex h-[calc(100dvh-10.5rem)] min-h-[560px] flex-col overflow-hidden lg:h-[calc(100dvh-6.75rem)]">
        <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border bg-card px-3 sm:px-4">
          {/* Mobile conversations sheet */}
          <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
            <SheetTrigger asChild>
              <Button variant="outline" size="icon" className="lg:hidden" aria-label="Open conversations">
                <PanelLeft className="h-4 w-4" aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="flex w-[280px] flex-col p-4">
              <SheetHeader className="p-0 text-left">
                <SheetTitle className="text-sm font-semibold">Conversations</SheetTitle>
              </SheetHeader>
              <div className="mt-3 flex min-h-0 flex-1 flex-col">{sidebarContent}</div>
            </SheetContent>
          </Sheet>

          <span className="flex items-center gap-2.5 pl-1 lg:pl-0">
            <NoemaAiMark size={22} />
            <span className="text-sm font-semibold tracking-[-0.015em]">
              Noema <span className="noema-gradient-text font-extrabold">AI</span>
            </span>
            <span className="noema-chip hidden sm:inline-flex">
              <span className="noema-dot" data-tone="success" aria-hidden="true" />
              Grounded in your workspace
            </span>
          </span>

          <div className="ml-auto flex items-center gap-1.5">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground"
                  onClick={startNewConversation}
                  aria-label="New conversation"
                >
                  <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>New conversation</TooltipContent>
            </Tooltip>
          </div>
        </header>

        {itemId && (
          <div className="flex items-start gap-2.5 border-b border-warning/25 bg-warning/10 px-4 py-2.5 text-sm text-warning dark:text-amber-300">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p className="flex-1">
              Scoped to one item — asking about the item you came from. New questions stay scoped
              until cleared.
            </p>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 shrink-0 hover:bg-warning/15"
              aria-label="Clear item scope"
              onClick={() => {
                setItemId(null)
                router.go(activeId ? `/app/ask?c=${activeId}` : '/app/ask', { replace: true })
              }}
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        )}

        {/* Messages / hero */}
        <div ref={scrollRef} className="noema-scroll min-h-0 flex-1 overflow-y-auto">
          {!activeId ? (
            /* ── Hero: first visit, no conversation yet ── */
            <div className="flex h-full flex-col items-center justify-center px-4 pb-10 pt-10 text-center sm:px-6">
              <FadeIn>
                <div className="noema-glow noema-float isolate">
                  <NoemaMascot size={64} />
                </div>
              </FadeIn>
              <FadeIn delay={0.08}>
                <h2 className="noema-display-sm mt-7 text-[1.85rem] text-foreground sm:text-[2.35rem]">
                  {greeting}
                  {firstName !== 'there' ? `, ${firstName}` : ''}.
                </h2>
              </FadeIn>
              <FadeIn delay={0.15}>
                <p className="mt-3 max-w-md text-[15px] leading-relaxed text-muted-foreground">
                  What should we understand together? Answers cite their sources — or say so when
                  they don&apos;t.
                </p>
              </FadeIn>
              <FadeIn delay={0.22} className="mt-9 w-full max-w-2xl">
                {composerNode}
              </FadeIn>
              <Stagger
                className="mt-5 flex w-full max-w-2xl flex-wrap items-center justify-center gap-2"
                delay={0.3}
                gap={0.07}
              >
                {SUGGESTIONS.map((s) => (
                  <StaggerItem key={s.label}>
                    <button
                      type="button"
                      onClick={() => {
                        setInput(s.label)
                        textareaRef.current?.focus()
                      }}
                      className="noema-card noema-press group inline-flex items-center gap-2 px-4 py-2 text-[13px] text-muted-foreground transition-colors duration-200 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text"
                    >
                      <s.icon
                        className="h-3.5 w-3.5 text-muted-foreground transition-colors duration-200 group-hover:text-brand-text"
                        aria-hidden="true"
                      />
                      {s.label}
                    </button>
                  </StaggerItem>
                ))}
              </Stagger>
              <FadeIn delay={0.45}>
                <p className="mt-8 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                    Cited answers
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-brand-text" aria-hidden="true" />
                    Skills via /
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    {(() => {
                      const ModeIcon = accessModeMeta(accessMode).icon
                      return <ModeIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    })()}
                    {accessMode === 'none'
                      ? 'Read-only mode'
                      : accessMode === 'full'
                        ? 'Acts immediately'
                        : 'Asks before it acts'}
                  </span>
                </p>
              </FadeIn>
            </div>
          ) : conversationQuery.isLoading ? (
            <div className="mx-auto w-full max-w-3xl p-6">
              <LoadingRows rows={4} />
            </div>
          ) : conversationQuery.isError ? (
            <div className="mx-auto w-full max-w-3xl p-6">
              <ErrorNote
                message="Could not load this conversation."
                onRetry={() => void conversationQuery.refetch()}
              />
            </div>
          ) : messages.length === 0 ? (
            <div className="p-6 pb-44">
              <EmptyState
                title="This conversation is empty"
                description="Ask a question below to get started."
              />
            </div>
          ) : (
            <div className="mx-auto w-full max-w-3xl space-y-6 px-3 pb-[calc(12rem+env(safe-area-inset-bottom))] pt-6 sm:px-6">
              {messages.map((m) =>
                m.role === 'user' ? (
                  <FadeIn key={m.id} className="flex justify-end" y={6}>
                    <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-foreground px-4 py-3 text-[15px] leading-relaxed text-background noema-shadow-soft">
                      {m.content}
                    </div>
                  </FadeIn>
                ) : (
                  <AssistantMessage
                    key={m.id}
                    message={m}
                    feedbackBusy={feedbackBusy === m.id}
                    onCopy={() => void copyMessage(m)}
                    onSave={() => void saveToKnowledge(m)}
                    onFeedback={(f) => void sendFeedback(m, f)}
                    onDelegate={() => delegateToAgent(m)}
                  />
                )
              )}
              {sending &&
                (streamingText !== null ? (
                  <StreamingAnswer text={streamingText} />
                ) : (
                  <ThinkingNote status={streamStatus} />
                ))}
            </div>
          )}
        </div>

        {/* Floating glass composer — pinned over the scroll area while a
            conversation is open (the hero owns the composer otherwise). The
            messages column carries matching bottom padding so the latest
            answer always clears the dock. */}
        {activeId && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-[linear-gradient(to_top,var(--card)_78%,transparent)] px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-10 sm:px-6">
            <div className="pointer-events-auto mx-auto w-full max-w-3xl">
              {sendError && (
                <div className="mb-2">
                  <ErrorNote message={sendError} onRetry={() => void sendQuestion(input)} />
                </div>
              )}
              {composerNode}
              <p className="mt-2 text-center text-[11px] text-muted-foreground">
                Noema AI grounds every answer in your sources — and says so when it can&apos;t.
              </p>
            </div>
          </div>
        )}
        {!activeId && sendError && (
          <div className="px-3 pb-3 sm:px-4">
            <div className="mx-auto max-w-2xl">
              <ErrorNote message={sendError} onRetry={() => void sendQuestion(input)} />
            </div>
          </div>
        )}
      </section>

      {/* Rename dialog */}
      <Dialog
        open={!!renameTarget}
        onOpenChange={(open) => {
          if (!open) setRenameTarget(null)
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Rename conversation</DialogTitle>
            <DialogDescription>Give this conversation a clearer name.</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void submitRename()
            }}
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label htmlFor="rename-title">Title</Label>
              <Input
                id="rename-title"
                value={renameTitle}
                onChange={(e) => setRenameTitle(e.target.value)}
                placeholder="Conversation title"
                autoFocus
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRenameTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!renameTitle.trim() || renameSaving}>
                {renameSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this conversation?</AlertDialogTitle>
            <AlertDialogDescription>
              “{deleteTarget?.title}” and its messages will be permanently removed. This cannot be
              undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={deleting}
              onClick={(e) => {
                e.preventDefault()
                void confirmDelete()
              }}
            >
              {deleting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Trash2 className="h-4 w-4" aria-hidden="true" />}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

/* ---------------------------------------------------------------------------
 * Thinking indicator with the brand shimmer.
 * ------------------------------------------------------------------------- */
function ThinkingNote({ status }: { status?: string | null }) {
  return (
    <div className="noema-ring-live flex items-center gap-3.5 rounded-2xl border border-border bg-card noema-shadow-soft px-4 py-3.5 sm:px-5">
      <span className="noema-glow noema-glow-sm isolate relative flex shrink-0 items-center justify-center">
        <NoemaAiMark size={28} />
      </span>
      <div className="min-w-0">
        <p className="noema-shimmer text-sm font-semibold">Noema AI is thinking</p>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">
          {status ?? 'Searching your knowledge and weighing sources…'}
        </p>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------------------
 * Streaming answer — renders tokens as they arrive, with a soft cursor.
 * ------------------------------------------------------------------------- */
function StreamingAnswer({ text }: { text: string }) {
  return (
    <article className="noema-rise" aria-live="polite">
      <div className="noema-ring-live rounded-2xl border border-border bg-card noema-shadow-soft p-4 sm:p-6">
        <header className="flex items-center gap-2.5">
          <NoemaAiMark size={22} />
          <span className="text-sm font-semibold tracking-[-0.015em]">
            Noema <span className="noema-gradient-text font-extrabold">AI</span>
          </span>
          <span className="noema-chip" data-tone="brand">
            answering…
          </span>
        </header>
        <div className="mt-3">
          <AnswerMarkdown content={text} citations={[]} />
          <span className="noema-caret" aria-hidden="true" />
        </div>
      </div>
    </article>
  )
}

/* ---------------------------------------------------------------------------
 * Assistant answer — a full-width white card with the AI mark, prose body,
 * gold citations, grounding chips, sources and quiet actions.
 * ------------------------------------------------------------------------- */
function AssistantMessage({
  message,
  feedbackBusy,
  onCopy,
  onSave,
  onFeedback,
  onDelegate,
}: {
  message: MessageData
  feedbackBusy: boolean
  onCopy: () => void
  onSave: () => void
  onFeedback: (feedback: 'helpful' | 'unhelpful') => void
  onDelegate: () => void
}) {
  const router = useRouter()
  return (
    <article className="noema-rise">
      <div className="noema-shadow-soft rounded-2xl border border-border bg-card p-4 sm:p-6">
        <header className="flex items-center gap-2.5">
          <NoemaAiMark size={22} />
          <span className="text-sm font-semibold tracking-[-0.015em]">
            Noema <span className="noema-gradient-text font-extrabold">AI</span>
          </span>
          <span className="noema-count ml-auto text-xs text-muted-foreground">
            {timeAgo(message.createdAt)}
          </span>
        </header>

        <div className="mt-3">
          <AnswerMarkdown content={message.content} citations={message.citations} />
        </div>

        {/* Agentic action — proposal to approve, or the executed result */}
        {message.action && <ActionCard message={message} />}

        {/* Grounding line — always honest about where the answer came from */}
        <div className="mt-4">
          {message.grounded ? (
            <span className="noema-chip" data-tone="success">
              <span className="noema-dot" data-tone="success" aria-hidden="true" />
              Answered from your workspace — {message.citations.length}{' '}
              {message.citations.length === 1 ? 'source' : 'sources'}
            </span>
          ) : (
            <span className="noema-chip" data-tone="warning">
              <span className="noema-dot" data-tone="warning" aria-hidden="true" />
              General knowledge — no workspace sources matched
            </span>
          )}
        </div>

        {/* Sources — numbered to match the [n] citation chips in the answer */}
        {message.citations.length > 0 && (
          <div className="noema-inset mt-3 p-3">
            <p className="noema-label mb-2 px-1">Sources</p>
            <ol className="space-y-0.5">
              {message.citations.map((c, i) => (
                <li key={`${c.itemId}-${i}`}>
                  <button
                    type="button"
                    onClick={() => router.go(`/app/knowledge/${c.itemId}`)}
                    aria-label={`Open source ${i + 1}: ${c.title}`}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text"
                  >
                    <span className="noema-cite shrink-0" aria-hidden="true">
                      {i + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{c.title}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {TYPE_LABELS[c.contentType] ?? c.contentType}
                        {c.snippet ? ` · ${c.snippet}` : ''}
                      </span>
                    </span>
                    <span
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-card text-muted-foreground"
                      aria-hidden="true"
                    >
                      <ContentTypeIcon type={c.contentType} className="h-3.5 w-3.5" />
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </div>
        )}

        {/* Actions — quiet ghosts; feedback picks up a gold active state */}
        <div className="mt-3 flex items-center gap-0.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground" onClick={onCopy} aria-label="Copy answer">
                <Copy className="h-4 w-4" aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Copy</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground" onClick={onSave} aria-label="Save answer to knowledge">
                <BookmarkPlus className="h-4 w-4" aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Save to knowledge</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className={cn(
                  'h-8 w-8 text-muted-foreground hover:text-foreground',
                  message.feedback === 'helpful' &&
                    'bg-brand/15 text-brand-text hover:bg-brand/25 hover:text-brand-text'
                )}
                disabled={feedbackBusy}
                onClick={() => onFeedback('helpful')}
                aria-label="Mark answer as helpful"
              >
                <ThumbsUp className="h-4 w-4" aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Helpful</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className={cn(
                  'h-8 w-8 text-muted-foreground hover:text-foreground',
                  message.feedback === 'unhelpful' &&
                    'bg-brand/15 text-brand-text hover:bg-brand/25 hover:text-brand-text'
                )}
                disabled={feedbackBusy}
                onClick={() => onFeedback('unhelpful')}
                aria-label="Mark answer as unhelpful"
              >
                <ThumbsDown className="h-4 w-4" aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Not helpful</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground" onClick={onDelegate} aria-label="Delegate as agent task">
                <Bot className="h-4 w-4" aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Delegate as agent task</TooltipContent>
          </Tooltip>
        </div>
      </div>
    </article>
  )
}

/* ---------------------------------------------------------------------------
 * ActionCard — the agentic action attached to an assistant message.
 * proposed → Approve / Dismiss; executed → success card with links;
 * declined / failed → honest muted states.
 * ------------------------------------------------------------------------- */
function ActionCard({ message }: { message: MessageData }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState<'approve' | 'decline' | null>(null)
  const action = message.action
  if (!action) return null

  const kindLabel =
    action.intent.intent === 'note'
      ? 'note'
      : action.intent.intent === 'project'
        ? 'project'
        : action.intent.intent === 'document'
          ? 'document'
          : 'item'

  const proposedTitle =
    action.intent.note?.title ?? action.intent.project?.name ?? action.intent.document?.title ?? ''

  const decide = async (decision: 'approve' | 'decline') => {
    if (busy) return
    setBusy(decision)
    try {
      const res = await api<{ status: string; result?: NonNullable<MessageData['action']>['result'] }>(
        '/api/ask/action',
        jsonBody({ messageId: message.id, decision })
      )
      // Refresh the conversation (and any surface the action touched).
      void queryClient.invalidateQueries({ queryKey: ['noema-conversation'] })
      void queryClient.invalidateQueries({ queryKey: ['knowledge'] })
      void queryClient.invalidateQueries({ queryKey: ['overview'] })
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
      void queryClient.invalidateQueries({ queryKey: ['noema-projects'] })
      void queryClient.invalidateQueries({ queryKey: ['noema-documents'] })
      void queryClient.invalidateQueries({ queryKey: ['graph'] })
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      if (decision === 'approve' && res.status === 'executed' && res.result) {
        toast.success(`Created the ${res.result.type} “${res.result.title}”`, {
          action: { label: 'Open', onClick: () => router.go(res.result!.url) },
        })
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Could not complete the action.')
    } finally {
      setBusy(null)
    }
  }

  // ── Executed ─────────────────────────────────────────────────────────────
  if (action.status === 'executed' && action.result) {
    const result = action.result
    return (
      <div className="noema-inset mt-4 p-3.5">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-success/25 bg-success/10">
            <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold capitalize">
              {result.type} created — {result.title}
            </p>
            {result.connections.length > 0 && (
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Connected to{' '}
                {result.connections
                  .slice(0, 3)
                  .map((c) => `“${c.otherTitle}”`)
                  .join(', ')}
                {result.connections.length > 3
                  ? ` +${result.connections.length - 3} more`
                  : ''}
              </p>
            )}
          </div>
          <Button variant="outline" size="sm" className="h-7 shrink-0 rounded-lg px-2.5 text-xs" asChild>
            <a href={`#${result.url}`}>Open</a>
          </Button>
        </div>
      </div>
    )
  }

  // ── Declined ─────────────────────────────────────────────────────────────
  if (action.status === 'declined') {
    return (
      <div className="noema-inset mt-4 flex items-center gap-2.5 p-3 text-xs text-muted-foreground">
        <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Action declined — nothing was created.
      </div>
    )
  }

  // ── Failed ───────────────────────────────────────────────────────────────
  if (action.status === 'failed') {
    return (
      <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-warning/30 bg-warning/10 p-3 text-xs text-warning dark:text-amber-300">
        <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        The action couldn&apos;t complete. You can ask again or create it manually.
      </div>
    )
  }

  // ── Proposed — awaiting the user's decision ─────────────────────────────
  return (
    <div
      className="noema-rise mt-4 rounded-xl border border-brand-deep/30 bg-brand/10 p-3.5"
      data-testid="action-proposal"
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-brand-deep/30 bg-brand/15">
          <ShieldCheck className="h-4 w-4 text-brand-text" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">
            Create this {kindLabel}
            {proposedTitle ? ` — “${proposedTitle}”` : ''}?
          </p>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
            Noema AI is in &ldquo;ask first&rdquo; mode — nothing is saved until you approve.
          </p>
          {action.intent.note?.tags && action.intent.note.tags.length > 0 && (
            <p className="mt-1.5 flex flex-wrap gap-1.5">
              {action.intent.note.tags.slice(0, 6).map((tag) => (
                <span key={tag} className="noema-chip">
                  {tag}
                </span>
              ))}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 rounded-lg px-3 text-xs"
            disabled={busy !== null}
            onClick={() => void decide('decline')}
          >
            {busy === 'decline' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : 'Dismiss'}
          </Button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void decide('approve')}
            className="btn-3d noema-press noema-ripple h-8 px-3 text-xs"
          >
            {busy === 'approve' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              'Approve & create'
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
