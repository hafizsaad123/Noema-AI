// Persistent AI sidebar — Noema AI available from every workspace view.
//
// This is the product's intelligence layer (spec §03.A): a compact but fully
// real chat surface with streaming answers, grounded citations, skills via
// "/", the three agentic access modes, and action approval — sharing the
// exact same backend pipeline as the full Ask page (/api/ask, /api/ask/action).
//
// v4 "Ink & Gold": a floating white panel with lifted shadow and gold spark
// accents; ink-dark user bubbles, gold composer send, and a squircular gold
// launcher that echoes the Noema mark.
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from '@/app/router'
import { useSessionStore } from '@/app/session-store'
import { useAiSidebar } from '@/components/noema/app/ai-sidebar-store'
import { api, apiStream, jsonBody, ApiError } from '@/lib/noema/client'
import { NoemaAiMark } from '@/components/noema/shared/logo'
import { AnswerMarkdown } from '@/components/noema/shared/answer-markdown'
import { skillIcon } from '@/components/noema/app/skills'
import type { ConversationSummary, MessageData, SkillData, Citation } from '@/components/noema/shared/types'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Button } from '@/components/ui/button'
import { SPRING_SOFT, StaggerItem } from '@/components/noema/shared/motion'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import {
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  ExternalLink,
  Loader2,
  MessageSquarePlus,
  PanelRightClose,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Zap,
} from 'lucide-react'

// ---------------------------------------------------------------------------
// Types & constants
// ---------------------------------------------------------------------------

interface ConversationDetail {
  conversation: {
    id: string
    title: string
    projectId: string | null
    project: { id: string; name: string; color: string } | null
  }
  messages: MessageData[]
}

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
    description: 'Answers only — never creates or changes anything.',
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
    description: 'Creates notes, projects and documents immediately.',
  },
]

function accessModeMeta(mode: AiAccessMode) {
  return ACCESS_MODES.find((m) => m.value === mode) ?? ACCESS_MODES[1]
}

const SUGGESTIONS = [
  'What did I capture this week?',
  'Find the invoice from around August',
  'Summarize my latest notes',
]

const CONVERSATION_KEY = 'noema:ai-sidebar-conversation'

// ---------------------------------------------------------------------------
// Launcher — floating button shown across the app (hidden on /app/ask)
// ---------------------------------------------------------------------------

export function AiSidebarLauncher() {
  const router = useRouter()
  const openSidebar = useAiSidebar((s) => s.openSidebar)
  const open = useAiSidebar((s) => s.open)
  if (open || router.path.startsWith('/app/ask')) return null
  return (
    <button
      type="button"
      onClick={() => openSidebar()}
      aria-label="Open Noema AI"
      className="btn-3d noema-press noema-pop fixed! bottom-5 right-5 z-40 h-12 w-12 sm:bottom-6 sm:right-6"
    >
      <Sparkles className="h-5 w-5 shrink-0" aria-hidden="true" />
    </button>
  )
}

// ---------------------------------------------------------------------------
// Sidebar panel
// ---------------------------------------------------------------------------

export function AiSidebar() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const session = useSessionStore((s) => s.session)
  const refreshSession = useSessionStore((s) => s.refresh)
  const { open, closeSidebar, conversationId, setConversationId, consumePendingQuestion } = useAiSidebar()

  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const [streamingText, setStreamingText] = useState<string | null>(null)
  const [streamStatus, setStreamStatus] = useState<string | null>(null)
  const [activeSkill, setActiveSkill] = useState<SkillData | null>(null)
  const [slashIndex, setSlashIndex] = useState(0)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const sentPendingRef = useRef(false)

  // Restore the last sidebar conversation once, on first open.
  useEffect(() => {
    if (!open || conversationId) return
    try {
      const saved = window.localStorage.getItem(CONVERSATION_KEY)
      if (saved) setConversationId(saved)
    } catch {
      // storage unavailable — start fresh
    }
  }, [open, conversationId, setConversationId])

  // Persist the active sidebar conversation.
  useEffect(() => {
    if (!conversationId) return
    try {
      window.localStorage.setItem(CONVERSATION_KEY, conversationId)
    } catch {
      // ignore
    }
  }, [conversationId])

  // Escape closes the panel.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeSidebar()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, closeSidebar])

  // Agentic access mode — server-persisted preference (shared with settings).
  const accessMode: AiAccessMode = session?.user?.preferences?.aiAccessMode ?? 'permission'
  const changeAccessMode = async (mode: AiAccessMode) => {
    if (mode === accessMode) return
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
    }
  }

  // Recent conversations (switcher) and the active one.
  const conversationsQuery = useQuery({
    queryKey: ['noema-conversations'],
    queryFn: () => api<{ conversations: ConversationSummary[] }>('/api/conversations'),
    enabled: open,
  })
  const conversationQuery = useQuery({
    queryKey: ['noema-conversation', conversationId],
    queryFn: () => api<ConversationDetail>(`/api/conversations/${conversationId}`),
    enabled: open && !!conversationId,
  })
  const skillsQuery = useQuery({
    queryKey: ['noema-skills'],
    queryFn: () => api<{ skills: SkillData[] }>('/api/skills'),
    enabled: open,
  })

  const messages = useMemo(
    () => conversationQuery.data?.messages ?? [],
    [conversationQuery.data]
  )
  const enabledSkills = useMemo(
    () => (skillsQuery.data?.skills ?? []).filter((s) => s.enabled),
    [skillsQuery.data]
  )

  // Skills slash palette — "/" is reserved for skills (same rule as the full page).
  const slashOpen = input.startsWith('/') && !sending
  const slashQuery = input.slice(1).toLowerCase()
  const slashItems = useMemo(
    () =>
      !slashOpen
        ? []
        : enabledSkills.filter(
            (s) => s.slug.includes(slashQuery) || s.name.toLowerCase().includes(slashQuery)
          ),
    [slashOpen, enabledSkills, slashQuery]
  )
  useEffect(() => setSlashIndex(0), [slashQuery])

  const selectSkill = (skill: SkillData) => {
    setActiveSkill(skill)
    setInput('')
    textareaRef.current?.focus()
  }

  // Auto-grow composer.
  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`
  }, [input])

  // Auto-scroll.
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length, streamingText, sending, streamStatus])

  // -- Sending (same streaming pipeline as the full page) ---------------------

  const sendQuestion = useCallback(
    async (questionText: string) => {
      const question = questionText.trim()
      if (!question || sending) return
      setSending(true)
      setSendError(null)
      setInput('')
      setStreamingText(null)
      setStreamStatus(null)

      const currentId = conversationId
      const skillId = activeSkill?.id ?? null
      if (activeSkill) setActiveSkill(null)

      const optimistic = (id: string) => {
        queryClient.setQueryData<ConversationDetail>(['noema-conversation', id], (prev) => ({
          conversation:
            prev?.conversation ?? {
              id,
              title: question.slice(0, 80),
              projectId: null,
              project: null,
            },
          messages: [
            ...(prev?.messages ?? []).filter((m) => m.id !== 'optimistic-user'),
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
        }))
      }
      if (currentId) optimistic(currentId)

      try {
        let targetId = currentId
        let sawMeta = false
        let finalMessage: MessageData | null = null
        let streamError: string | null = null

        try {
          await apiStream(
            '/api/ask',
            {
              question,
              conversationId: currentId ?? undefined,
              skillId,
              stream: true,
            },
            {
              onMeta: (id) => {
                sawMeta = true
                if (!targetId) {
                  targetId = id
                  optimistic(id)
                  setConversationId(id)
                }
              },
              onStatus: (text) => setStreamStatus(text),
              onToken: (delta) => setStreamingText((prev) => (prev ?? '') + delta),
              onDone: (message) => {
                finalMessage = message as MessageData
              },
              onError: (message) => {
                streamError = message
              },
            }
          )
        } catch (streamErr) {
          if (!sawMeta) throw streamErr
          streamError = streamErr instanceof Error ? streamErr.message : 'The connection was interrupted.'
        }

        if (streamError && !finalMessage) throw new Error(streamError)
        if (!finalMessage) {
          if (targetId) {
            await queryClient.invalidateQueries({ queryKey: ['noema-conversation', targetId] })
          }
          return
        }

        const answer: MessageData = finalMessage
        if (!targetId) return
        const mergeId: string = targetId
        queryClient.setQueryData<ConversationDetail>(['noema-conversation', mergeId], (prev) => {
          const prior = (prev?.messages ?? []).filter((m) => m.id !== 'optimistic-user')
          return {
            conversation:
              prev?.conversation ?? {
                id: mergeId,
                title: question.slice(0, 80),
                projectId: null,
                project: null,
              },
            messages: [
              ...prior,
              {
                id: `local-user-${answer.id}`,
                role: 'user' as const,
                content: question,
                citations: [],
                grounded: true,
                feedback: null,
                action: null,
                createdAt: new Date().toISOString(),
              },
              answer,
            ],
          }
        })
        void queryClient.invalidateQueries({ queryKey: ['noema-conversations'] })
        if (skillId) void queryClient.invalidateQueries({ queryKey: ['noema-skills'] })
      } catch (err) {
        if (currentId) {
          queryClient.setQueryData<ConversationDetail>(['noema-conversation', currentId], (prev) =>
            prev ? { ...prev, messages: prev.messages.filter((m) => m.id !== 'optimistic-user') } : prev
          )
        }
        setInput(question)
        setSendError(
          err instanceof ApiError && err.status === 429
            ? 'You are asking questions very quickly — wait a few seconds and try again.'
            : err instanceof Error
              ? err.message
              : 'Something went wrong. Please try again.'
        )
      } finally {
        setSending(false)
        setStreamingText(null)
        setStreamStatus(null)
      }
    },
    [activeSkill, conversationId, queryClient, sending, setConversationId]
  )

  // Auto-send a question injected by another view (e.g. Inbox "Ask Noema AI").
  useEffect(() => {
    if (!open || sending) return
    const pending = consumePendingQuestion()
    if (pending && !sentPendingRef.current) {
      sentPendingRef.current = true
      void sendQuestion(pending)
    }
    if (!pending) sentPendingRef.current = false
  }, [open, sending, consumePendingQuestion, sendQuestion])

  const submitComposer = async () => {
    if (slashOpen && slashItems.length > 0) {
      selectSkill(slashItems[Math.min(slashIndex, slashItems.length - 1)])
      return
    }
    const text = input.trim()
    if (!text) return
    await sendQuestion(text)
  }

  const newConversation = () => {
    setConversationId(null)
    setInput('')
    setSendError(null)
    textareaRef.current?.focus()
  }

  const modeMeta = accessModeMeta(accessMode)
  const reduced = useReducedMotion()

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  // Message entrance — a mount-driven stagger (≤ 30 messages); the shared
  // Stagger is scroll-triggered, which mis-fires inside the sliding panel.
  // Messages appended after the initial batch simply appear — no artificial
  // delay on the answer you are waiting for.
  const messageItems = messages.map((m) =>
    m.role === 'user' ? (
      <StaggerItem key={m.id} className="flex justify-end" y={8}>
        <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-ink px-3.5 py-2.5 text-sm leading-relaxed text-primary-foreground">
          {m.content}
        </div>
      </StaggerItem>
    ) : (
      <StaggerItem key={m.id} y={8}>
        <SidebarAnswer message={m} />
      </StaggerItem>
    )
  )

  const streamingNode =
    sending &&
    (streamingText !== null ? (
      <div aria-live="polite">
        <div className="flex items-center gap-2">
          <NoemaAiMark size={18} />
          <span className="text-xs font-semibold">
            Noema <span className="noema-gradient-text font-extrabold">AI</span>
            <span className="ml-1.5 font-normal text-muted-foreground">answering…</span>
          </span>
        </div>
        <div className="noema-topline noema-ring-live mt-2 rounded-2xl border border-border bg-card p-3.5">
          <AnswerMarkdown content={streamingText} citations={[]} />
          <span className="noema-caret" aria-hidden="true" />
        </div>
      </div>
    ) : (
      <div className="flex items-center gap-3">
        <span className="noema-glow noema-glow-sm noema-breathe flex shrink-0 items-center justify-center">
          <NoemaAiMark size={24} />
        </span>
        <div>
          <p className="noema-shimmer text-xs font-semibold">Noema AI is thinking</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {streamStatus ?? 'Searching your knowledge…'}
          </p>
        </div>
      </div>
    ))

  return (
    <AnimatePresence>
      {/* Backdrop — mobile only */}
      {open && (
        <motion.div
          key="ai-sidebar-backdrop"
          className="fixed inset-0 z-40 bg-background/60 backdrop-blur-[2px] lg:hidden"
          onClick={closeSidebar}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          aria-hidden="true"
        />
      )}
      {open && (
        <motion.aside
          key="ai-sidebar-panel"
          role="complementary"
          aria-label="Noema AI assistant"
          className="fixed inset-y-0 right-0 z-50 flex w-full flex-col border-l border-border bg-card noema-shadow-lift sm:inset-y-3 sm:right-3 sm:max-w-[440px] sm:rounded-2xl sm:border"
          initial={reduced ? false : { x: '100%' }}
          animate={{ x: 0 }}
          exit={reduced ? { opacity: 0 } : { x: '100%' }}
          transition={reduced ? { duration: 0.18 } : SPRING_SOFT}
        >
        {/* Header */}
        <header className="flex h-14 shrink-0 items-center gap-2.5 border-b border-border px-3 sm:px-4">
          <NoemaAiMark size={24} />
          <div className="min-w-0">
            <p className="text-sm font-semibold leading-tight tracking-[-0.015em]">
              Noema <span className="noema-gradient-text font-extrabold">AI</span>
            </p>
            <p className="truncate text-[11px] leading-tight text-muted-foreground">
              Grounded in your workspace
            </p>
          </div>

          <div className="ml-auto flex items-center gap-1">
            {/* Conversation switcher */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="h-8 gap-1.5 px-2 text-xs" aria-label="Conversations">
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  History
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-72">
                <DropdownMenuLabel className="text-xs">Recent conversations</DropdownMenuLabel>
                {(conversationsQuery.data?.conversations ?? []).slice(0, 10).map((c) => (
                  <DropdownMenuItem
                    key={c.id}
                    onClick={() => setConversationId(c.id)}
                    className={cn(c.id === conversationId && 'bg-accent')}
                  >
                    <Check
                      className={cn('h-3.5 w-3.5 shrink-0', c.id === conversationId ? 'opacity-100' : 'opacity-0')}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate text-xs">{c.title}</span>
                  </DropdownMenuItem>
                ))}
                {(conversationsQuery.data?.conversations ?? []).length === 0 && (
                  <p className="px-2 py-3 text-center text-xs text-muted-foreground">No conversations yet</p>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={newConversation}>
                  <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
                  New conversation
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              aria-label="Open full Noema AI view"
              onClick={() => {
                closeSidebar()
                router.go(conversationId ? `/app/ask?c=${conversationId}` : '/app/ask')
              }}
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Close" onClick={closeSidebar}>
              <PanelRightClose className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </header>

        {/* Messages */}
        <div ref={scrollRef} className="noema-scroll min-h-0 flex-1 overflow-y-auto">
          {messages.length === 0 && !sending ? (
            <div className="flex h-full flex-col items-center justify-center gap-5 px-6 py-10 text-center">
              <span className="noema-glow noema-glow-sm flex h-14 w-14 items-center justify-center">
                <NoemaAiMark size={34} />
              </span>
              <div className="max-w-[300px]">
                <p className="text-sm font-semibold tracking-[-0.01em]">Ask about anything you know</p>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                  Find files, compare versions, summarize suppliers — Noema AI investigates your
                  workspace and cites its sources.
                </p>
              </div>
              <div className="flex w-full max-w-[280px] flex-col gap-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => void sendQuestion(s)}
                    className="noema-card noema-press w-full px-4 py-2.5 text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : messages.length <= 30 ? (
            <motion.div
              className="space-y-5 px-3 py-4 sm:px-4"
              initial={reduced ? false : 'hidden'}
              animate="show"
              variants={{
                hidden: {},
                show: { transition: { staggerChildren: 0.05 } },
              }}
            >
              {messageItems}
              {streamingNode}
            </motion.div>
          ) : (
            <div className="space-y-5 px-3 py-4 sm:px-4">
              {messageItems}
              {streamingNode}
            </div>
          )}
        </div>

        {/* Composer */}
        <div className="shrink-0 border-t border-border px-3 py-3 sm:px-4">
          {sendError && (
            <p className="mb-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive" role="alert">
              {sendError}
            </p>
          )}

          {activeSkill && (
            <div className="mb-2 flex items-center gap-2 rounded-lg border border-primary/25 bg-primary/5 px-2.5 py-1.5 text-xs">
              {(() => {
                const Icon = skillIcon(activeSkill.icon)
                return <Icon className="h-3.5 w-3.5 shrink-0 text-brand-text" aria-hidden="true" />
              })()}
              <span className="min-w-0 flex-1 truncate font-medium">{activeSkill.name}</span>
              <span className="text-muted-foreground">applied to next answer</span>
              <button
                type="button"
                onClick={() => setActiveSkill(null)}
                className="px-1 text-muted-foreground hover:text-foreground"
                aria-label="Remove skill"
              >
                ×
              </button>
            </div>
          )}

          {/* Skills palette */}
          {slashOpen && (
            <div className="noema-inset noema-scroll mb-2 max-h-56 overflow-y-auto p-1.5">
              {slashItems.length > 0 ? (
                slashItems.map((s, i) => {
                  const Icon = skillIcon(s.icon)
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => selectSkill(s)}
                      onMouseEnter={() => setSlashIndex(i)}
                      className={cn(
                        'flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors',
                        i === slashIndex ? 'bg-accent' : 'hover:bg-accent/60'
                      )}
                    >
                      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-brand-text" aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-medium">{s.name}</span>
                        <span className="block truncate text-[11px] text-muted-foreground">{s.description}</span>
                      </span>
                      <kbd className="noema-kbd mt-0.5 shrink-0">/{s.slug}</kbd>
                    </button>
                  )
                })
              ) : (
                <p className="px-2.5 py-3 text-center text-xs text-muted-foreground">
                  {enabledSkills.length === 0
                    ? 'No skills yet — create one in Skills to give Noema AI reusable instructions.'
                    : 'No skills match.'}
                </p>
              )}
            </div>
          )}

          <div className="noema-inset noema-field flex items-end gap-2 p-2">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  void submitComposer()
                }
                if (slashOpen && e.key === 'ArrowDown') {
                  e.preventDefault()
                  setSlashIndex((i) => Math.min(i + 1, slashItems.length - 1))
                }
                if (slashOpen && e.key === 'ArrowUp') {
                  e.preventDefault()
                  setSlashIndex((i) => Math.max(i - 1, 0))
                }
              }}
              rows={1}
              placeholder="Ask, find, or describe what you need…"
              aria-label="Ask Noema AI"
              className="max-h-[140px] min-h-[44px] flex-1 resize-none rounded-lg bg-transparent px-1.5 py-1.5 text-sm leading-relaxed outline-none placeholder:text-muted-foreground"
            />
            <button
              type="button"
              onClick={() => void submitComposer()}
              disabled={sending || !input.trim()}
              aria-label="Send"
              className="btn-3d noema-press noema-ripple h-11 w-11 shrink-0"
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <ArrowUp className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* Access mode + hint row */}
          <div className="mt-2 flex items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex h-7 items-center gap-1.5 rounded-full border border-border px-2.5 text-[11px] font-medium text-muted-foreground transition-colors hover:border-brand-deep/30 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={`Noema AI access: ${modeMeta.title}`}
                >
                  {(() => {
                    const Icon = modeMeta.icon
                    return <Icon className="h-3 w-3" aria-hidden="true" />
                  })()}
                  {modeMeta.short}
                  <ChevronDown className="h-3 w-3" aria-hidden="true" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-72">
                <DropdownMenuLabel className="text-xs">Noema AI access</DropdownMenuLabel>
                {ACCESS_MODES.map((m) => {
                  const Icon = m.icon
                  return (
                    <DropdownMenuItem key={m.value} onClick={() => void changeAccessMode(m.value)}>
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-medium">{m.title}</span>
                        <span className="block text-[11px] leading-snug text-muted-foreground">{m.description}</span>
                      </span>
                      <Check
                        className={cn('h-3.5 w-3.5 shrink-0', m.value === accessMode ? 'opacity-100' : 'opacity-0')}
                        aria-hidden="true"
                      />
                    </DropdownMenuItem>
                  )
                })}
              </DropdownMenuContent>
            </DropdownMenu>
            <span className="truncate text-[11px] text-muted-foreground">
              {enabledSkills.length > 0 ? (
                <>
                  <kbd className="noema-kbd">/</kbd> skills
                </>
              ) : (
                'Answers cite your sources'
              )}
            </span>
          </div>
        </div>
      </motion.aside>
      )}
    </AnimatePresence>
  )
}

// ---------------------------------------------------------------------------
// Assistant answer — compact rendering with citations, sources and actions
// ---------------------------------------------------------------------------

function SidebarAnswer({ message }: { message: MessageData }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.content)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // clipboard unavailable
    }
  }

  return (
    <article>
      <div className="noema-topline rounded-2xl border border-border bg-card p-3.5 sm:p-4">
        <header className="flex items-center gap-2">
          <NoemaAiMark size={18} />
          <span className="text-xs font-semibold tracking-[-0.015em]">
            Noema <span className="noema-gradient-text font-extrabold">AI</span>
          </span>
          <span
            className={cn(
              'noema-count rounded-full px-1.5 py-px text-[10px] font-medium',
              message.grounded
                ? 'bg-success/10 text-success'
                : 'bg-warning/10 text-warning'
            )}
          >
            {message.grounded ? `Workspace · ${message.citations.length} sources` : 'General knowledge'}
          </span>
          <Button
            variant="ghost"
            size="icon"
            className="ml-auto h-6 w-6"
            onClick={() => void copy()}
            aria-label="Copy answer"
          >
            {copied ? (
              <Check className="h-3 w-3 text-success" aria-hidden="true" />
            ) : (
              <Copy className="h-3 w-3" aria-hidden="true" />
            )}
          </Button>
        </header>

        <div className="mt-2.5">
          <AnswerMarkdown content={message.content} citations={message.citations} />
        </div>

        {message.action && <SidebarActionCard message={message} />}

        {message.citations.length > 0 && (
          <div className="mt-2.5 space-y-1">
            <p className="noema-label">Sources</p>
            {message.citations.map((c: Citation, i: number) => (
              <a
                key={`${c.itemId}-${i}`}
                href={`#/app/knowledge/${c.itemId}`}
                className="block truncate rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px] text-muted-foreground transition-colors hover:border-brand-deep/40 hover:text-foreground"
              >
                <span className="noema-count font-medium text-foreground">[{i + 1}] {c.title}</span>
                <span className="ml-1">· {c.contentType}</span>
              </a>
            ))}
          </div>
        )}
      </div>
    </article>
  )
}

function SidebarActionCard({ message }: { message: MessageData }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState<'approve' | 'decline' | null>(null)
  const action = message.action
  if (!action) return null

  const decide = async (decision: 'approve' | 'decline') => {
    if (busy) return
    setBusy(decision)
    try {
      const res = await api<{ status: string; result?: NonNullable<MessageData['action']>['result'] }>(
        '/api/ask/action',
        jsonBody({ messageId: message.id, decision })
      )
      void queryClient.invalidateQueries({ queryKey: ['noema-conversation'] })
      void queryClient.invalidateQueries({ queryKey: ['knowledge'] })
      void queryClient.invalidateQueries({ queryKey: ['overview'] })
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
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

  if (action.status === 'executed' && action.result) {
    return (
      <div className="noema-inset mt-2.5 flex items-start gap-2.5 rounded-xl p-3">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold capitalize">
            {action.result.type} created — {action.result.title}
          </p>
        </div>
        <Button variant="outline" size="sm" className="h-7 shrink-0 rounded-lg px-2.5 text-xs" asChild>
          <a href={`#${action.result.url}`}>Open</a>
        </Button>
      </div>
    )
  }

  if (action.status === 'declined') {
    return (
      <div className="noema-inset mt-2.5 rounded-xl p-2.5 text-[11px] text-muted-foreground">
        Action declined — nothing was created.
      </div>
    )
  }

  if (action.status === 'failed') {
    return (
      <div className="mt-2.5 rounded-xl border border-warning/30 bg-warning/10 p-2.5 text-[11px] text-warning">
        The action failed — nothing was changed. Try asking again in the full view.
      </div>
    )
  }

  // Proposed — needs approval (permission mode).
  const kindLabel = action.intent.intent
  const proposedTitle =
    action.intent.note?.title ?? action.intent.project?.name ?? action.intent.document?.title ?? ''
  return (
    <div data-testid="sidebar-action-proposal" className="noema-inset mt-2.5 rounded-xl p-3">
      <p className="text-xs font-semibold capitalize">
        Create this {kindLabel}
        {proposedTitle ? <> — “{proposedTitle}”</> : null}?
      </p>
      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
        Noema AI is in “ask first” mode — nothing is saved until you approve.
      </p>
      <div className="mt-2.5 flex gap-2">
        <Button
          size="sm"
          className="noema-ripple h-7 rounded-lg px-3 text-xs"
          onClick={() => void decide('approve')}
          disabled={busy !== null}
        >
          {busy === 'approve' && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
          Approve &amp; create
        </Button>
        <Button
          size="sm"
          variant="outline"
          className="h-7 rounded-lg px-3 text-xs"
          onClick={() => void decide('decline')}
          disabled={busy !== null}
        >
          Dismiss
        </Button>
      </div>
    </div>
  )
}
