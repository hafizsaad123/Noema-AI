'use client'

// Chats — workspace team chat (ClickUp-style). Two surfaces in one view:
//   /app/chats         → channel landing: cards grid + create dialog
//   /app/chats/:id     → full-height channel: transcript, realtime, composer
//
// Real-time: a socket.io mini-service (port 3003, behind the proxy) fans out
// 'chat:message' events; sending always goes through the REST API so auth and
// the activity log stay the source of truth. A 5s poll on the messages query
// reconciles the transcript even when the socket service is not running.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { io } from 'socket.io-client'
import { motion, useReducedMotion } from 'framer-motion'
import { toast } from 'sonner'
import { format, isToday, isYesterday } from 'date-fns'
import { Check, ChevronDown, Hash, Pencil, Plus, SendHorizontal, Users, X } from 'lucide-react'

import { useRouter } from '@/app/router'
import { useSessionStore } from '@/app/session-store'
import { api, jsonBody, ApiError } from '@/lib/noema/client'
import { cn } from '@/lib/utils'
import { EASE } from '@/components/noema/shared/motion'
import { EmptyState, ErrorNote, LoadingRows } from '@/components/noema/shared/states'
import { PageHeader } from '@/components/noema/shared/page'
import { NoemaMascot } from '@/components/noema/shared/logo'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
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
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

// ---------------------------------------------------------------------------
// Types & contracts
// ---------------------------------------------------------------------------

interface ChannelData {
  id: string
  name: string
  topic: string | null
  createdAt: string
}

interface ChatMessageData {
  id: string
  userId: string
  authorName: string
  authorColor: string
  body: string
  createdAt: string
}

interface PendingMessage {
  id: string
  body: string
  createdAt: string
}

interface TeamMemberData {
  userId: string
  name: string | null
  email: string
  role: string
  avatarColor: string
  isYou: boolean
}

interface RenderedMessage extends ChatMessageData {
  pending: boolean
}

interface ChatMessageEvent {
  channelId?: string
  message?: ChatMessageData
}

interface ChatPresenceEvent {
  channelId?: string
  count?: number
}

interface ChatErrorEvent {
  channelId?: string | null
  error?: string
}

type ChatConnection = 'connecting' | 'live' | 'retry' | 'polling' | 'polling'

interface DayGroup {
  key: string
  label: string
  items: RenderedMessage[]
}

const MAX_BODY = 2000
const COUNTER_THRESHOLD = 1800
const MAX_TOPIC = 200
const AUTO_STICK_PX = 120

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function dayKey(iso: string): string {
  return format(new Date(iso), 'yyyy-MM-dd')
}

function dayLabel(iso: string): string {
  const date = new Date(iso)
  if (isToday(date)) return 'Today'
  if (isYesterday(date)) return 'Yesterday'
  return format(date, 'MMM d, yyyy')
}

function timeLabel(iso: string): string {
  return format(new Date(iso), 'HH:mm')
}

function initials(name: string): string {
  const parts = name.split(/[\s._-]+/).filter(Boolean)
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase()
  }
  return name.slice(0, 2).toUpperCase()
}

// ---------------------------------------------------------------------------
// View root — routes between landing and channel screen
// ---------------------------------------------------------------------------

export function ChatsView() {
  const router = useRouter()
  const path = router.path
  const id = path.startsWith('/app/chats/') ? path.slice('/app/chats/'.length) : ''
  if (id) return <ChannelScreen channelId={id} />
  return <ChannelsLanding />
}

// ---------------------------------------------------------------------------
// Landing — channel grid
// ---------------------------------------------------------------------------

function ChannelsLanding() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [createOpen, setCreateOpen] = useState(false)

  // Deep link: /app/chats?new=1 (sidebar “New channel”, command palette) opens
  // the create dialog. Derived during render so re-triggering works while the
  // view is already open; the param is replaced away for clean history.
  const wantsNew = router.query.get('new') === '1'
  const [seenNewParam, setSeenNewParam] = useState(false)
  if (wantsNew !== seenNewParam) {
    setSeenNewParam(wantsNew)
    if (wantsNew) setCreateOpen(true)
  }
  useEffect(() => {
    if (router.query.get('new') === '1') {
      router.go('/app/chats', { replace: true })
    }
  }, [router])

  const channelsQuery = useQuery({
    queryKey: ['noema-channels'],
    queryFn: () => api<{ channels: ChannelData[] }>('/api/channels'),
  })
  const teamQuery = useQuery({
    queryKey: ['noema-team'],
    queryFn: () => api<{ members: TeamMemberData[] }>('/api/team'),
    staleTime: 60_000,
    retry: 0,
  })

  const createMutation = useMutation({
    mutationFn: (payload: { name: string; topic?: string }) =>
      api<{ id: string }>('/api/channels', jsonBody(payload)),
    onSuccess: (res) => {
      toast.success('Channel created')
      setCreateOpen(false)
      void queryClient.invalidateQueries({ queryKey: ['noema-channels'] })
      void queryClient.invalidateQueries({ queryKey: ['shell-channels'] })
      router.go(`/app/chats/${res.id}`)
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not create the channel.')
    },
  })

  const channels = channelsQuery.data?.channels ?? []
  const members = teamQuery.data?.members ?? []

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <div className="noema-scroll flex-1 overflow-y-auto">
        <PageHeader
          eyebrow="Team"
          title="Chats"
          description="Conversations with your team — every decision, link and file stays searchable."
          actions={
            <button
              type="button"
              className="btn-3d-ink noema-press noema-ripple h-10 px-4 text-sm"
              onClick={() => setCreateOpen(true)}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New channel
            </button>
          }
        />

        {members.length > 1 && (
          <div className="mb-5 flex items-center gap-2.5 rounded-xl border border-border bg-card/60 px-4 py-2.5 text-xs text-muted-foreground">
            <Users className="h-3.5 w-3.5 shrink-0 text-brand-text" aria-hidden="true" />
            <p>
              Workspace-wide — every member of this workspace can read, search and join these
              channels.
            </p>
          </div>
        )}

        {channelsQuery.isLoading ? (
          <LoadingRows rows={3} />
        ) : channelsQuery.isError ? (
          <ErrorNote
            message="Could not load channels."
            onRetry={() => void channelsQuery.refetch()}
          />
        ) : channels.length === 0 ? (
          <div className="flex flex-col items-center gap-4 py-12 text-center">
            <NoemaMascot size={72} className="noema-float" />
            <div className="max-w-md space-y-1.5">
              <p className="text-base font-semibold text-foreground">No channels yet</p>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Conversations with your team — every decision, link and file stays searchable.
              </p>
            </div>
            <button
              type="button"
              className="btn-3d noema-press noema-ripple h-10 px-4 text-sm"
              onClick={() => setCreateOpen(true)}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New channel
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {channels.map((channel) => (
              <ChannelCard
                key={channel.id}
                channel={channel}
                onOpen={() => router.go(`/app/chats/${channel.id}`)}
              />
            ))}
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="flex min-h-[8rem] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border p-5 text-center text-muted-foreground transition-colors duration-200 hover:border-brand-deep/40 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text"
              aria-label="Create a new channel"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent">
                <Plus className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="text-sm font-medium text-foreground">New channel</span>
              <span className="text-xs">Start a conversation your whole workspace can join</span>
            </button>
          </div>
        )}
      </div>

      {/* Create channel dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          {createOpen && (
            <NewChannelForm
              submitting={createMutation.isPending}
              onCancel={() => setCreateOpen(false)}
              onSubmit={(payload) => createMutation.mutate(payload)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function ChannelCard({ channel, onOpen }: { channel: ChannelData; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="noema-card noema-lift group flex min-h-[8rem] flex-col gap-3 p-5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text"
      aria-label={`Open channel #${channel.name}`}
    >
      <div className="flex items-center gap-3">
        <span
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent transition-colors duration-200 group-hover:bg-brand-soft/70"
          aria-hidden="true"
        >
          <Hash className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        </span>
        <p className="min-w-0 truncate text-sm font-semibold text-foreground transition-colors duration-150 group-hover:text-brand-text">
          #{channel.name}
        </p>
      </div>
      <p className="line-clamp-2 min-h-[2.4rem] text-xs leading-relaxed text-muted-foreground">
        {channel.topic || 'No topic yet — open the channel to start the conversation.'}
      </p>
      <p className="noema-count mt-auto text-[0.6875rem] text-muted-foreground/70">
        Created {format(new Date(channel.createdAt), 'MMM d, yyyy')}
      </p>
    </button>
  )
}

function NewChannelForm({
  submitting,
  onCancel,
  onSubmit,
}: {
  submitting: boolean
  onCancel: () => void
  onSubmit: (payload: { name: string; topic?: string }) => void
}) {
  const [name, setName] = useState('')
  const [topic, setTopic] = useState('')
  const trimmedName = name.trim()
  const trimmedTopic = topic.trim()

  return (
    <>
      <DialogHeader>
        <DialogTitle>New channel</DialogTitle>
        <DialogDescription>
          Channels are workspace-wide — everyone in this workspace can read and join.
        </DialogDescription>
      </DialogHeader>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (!trimmedName || submitting) return
          onSubmit({
            name: trimmedName,
            ...(trimmedTopic ? { topic: trimmedTopic } : {}),
          })
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="channel-name">Name</Label>
          <Input
            id="channel-name"
            className="noema-field"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. launch-team"
            maxLength={60}
            required
            autoFocus
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="channel-topic">
            Topic <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Input
            id="channel-topic"
            className="noema-field"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="What is this channel about?"
            maxLength={MAX_TOPIC}
          />
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <button
            type="submit"
            className="btn-3d noema-press noema-ripple h-9 px-4 text-sm"
            disabled={!trimmedName || submitting}
          >
            {submitting ? 'Creating…' : 'Create channel'}
          </button>
        </DialogFooter>
      </form>
    </>
  )
}

// ---------------------------------------------------------------------------
// Channel screen — transcript + composer
// ---------------------------------------------------------------------------

function ChannelScreen({ channelId }: { channelId: string }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const session = useSessionStore((s) => s.session)
  const me = session?.user ?? null
  const myId = me?.id ?? null
  const activeRole = session?.workspaces.find((w) => w.id === session.activeWorkspaceId)?.role
  const canEditTopic = activeRole === 'owner' || activeRole === 'admin'

  // ---- data ----
  const channelsQuery = useQuery({
    queryKey: ['noema-channels'],
    queryFn: () => api<{ channels: ChannelData[] }>('/api/channels'),
  })
  const messagesQuery = useQuery({
    queryKey: ['channel-messages', channelId],
    queryFn: () => api<{ messages: ChatMessageData[] }>(`/api/channels/${channelId}/messages`),
    // Polling fallback: the transcript stays live even without the socket
    // service, and reconciles anything the realtime path misses.
    refetchInterval: 5000,
  })
  const teamQuery = useQuery({
    queryKey: ['noema-team'],
    queryFn: () => api<{ members: TeamMemberData[] }>('/api/team'),
    staleTime: 60_000,
    retry: 0,
  })

  const channels = channelsQuery.data?.channels ?? []
  const channel = channels.find((c) => c.id === channelId) ?? null
  const members = teamQuery.data?.members ?? []
  const displayName = channel?.name ?? 'Channel'

  // ---- realtime ----
  const [socketStatus, setSocketStatus] = useState<ChatConnection>('connecting')
  const [presence, setPresence] = useState<number | null>(null)

  const appendMessage = useCallback(
    (message: ChatMessageData) => {
      queryClient.setQueryData<{ messages: ChatMessageData[] }>(
        ['channel-messages', channelId],
        (prev) => {
          if (!prev) return { messages: [message] }
          if (prev.messages.some((m) => m.id === message.id)) return prev
          return { messages: [...prev.messages, message] }
        }
      )
    },
    [channelId, queryClient]
  )

  useEffect(() => {
    // Realtime is optional: when NEXT_PUBLIC_REALTIME_URL is not configured
    // (e.g. a deployment without the chat service), the transcript stays live
    // through polling — no socket connection is attempted at all.
    const realtimeUrl = process.env.NEXT_PUBLIC_REALTIME_URL
    if (!realtimeUrl) {
      setSocketStatus('polling')
      return
    }
    // The socket.io path is passed via the `path` option — putting it in the
    // URL would make the client treat it as a namespace ("Invalid namespace").
    const socket = io(realtimeUrl, {
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
      timeout: 8000,
    })
    setSocketStatus('connecting')

    socket.on('connect', () => {
      setSocketStatus('live')
      socket.emit('chat:join', { channelId })
    })
    socket.on('disconnect', () => setSocketStatus('retry'))
    socket.on('connect_error', () => setSocketStatus('retry'))
    socket.on('chat:message', (event: ChatMessageEvent) => {
      if (event?.channelId !== channelId || !event.message) return
      appendMessage(event.message)
    })
    socket.on('chat:presence', (event: ChatPresenceEvent) => {
      if (event?.channelId !== channelId) return
      setPresence(typeof event.count === 'number' ? event.count : null)
    })
    socket.on('chat:error', (event: ChatErrorEvent) => {
      if (event?.channelId !== channelId) return
      if (event.error) toast.error(event.error)
    })

    return () => {
      socket.emit('chat:leave', { channelId })
      socket.removeAllListeners()
      socket.disconnect()
      setPresence(null)
    }
  }, [channelId, appendMessage])

  // ---- optimistic sending (REST always — the socket or poll reconciles) ----
  const [pending, setPending] = useState<PendingMessage[]>([])

  const sendMessage = useCallback(
    async (body: string) => {
      const tempId = `pending:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`
      setPending((prev) => [...prev, { id: tempId, body, createdAt: new Date().toISOString() }])
      try {
        const res = await api<{ message: ChatMessageData }>(
          `/api/channels/${channelId}/messages`,
          jsonBody({ body })
        )
        appendMessage(res.message)
      } catch (err) {
        toast.error(err instanceof ApiError ? err.message : 'Message could not be sent.')
      } finally {
        setPending((prev) => prev.filter((m) => m.id !== tempId))
      }
    },
    [channelId, appendMessage]
  )

  // ---- topic inline edit ----
  const [editingTopic, setEditingTopic] = useState(false)
  const [topicDraft, setTopicDraft] = useState('')
  const updateTopicMutation = useMutation({
    mutationFn: (topic: string) =>
      api<{ ok: boolean }>(`/api/channels/${channelId}`, {
        method: 'PATCH',
        body: JSON.stringify({ topic }),
      }),
    onSuccess: () => {
      toast.success('Channel topic updated')
      setEditingTopic(false)
      void queryClient.invalidateQueries({ queryKey: ['noema-channels'] })
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not update the topic.')
    },
  })

  // ---- transcript ----
  const rendered = useMemo<RenderedMessage[]>(() => {
    const confirmed = messagesQuery.data?.messages ?? []
    const own: RenderedMessage[] = pending.map((p) => ({
      id: p.id,
      userId: myId ?? 'me',
      authorName: me?.name ?? me?.email ?? 'You',
      authorColor: me?.avatarColor ?? 'var(--brand-deep)',
      body: p.body,
      createdAt: p.createdAt,
      pending: true,
    }))
    return [...confirmed.map((m) => ({ ...m, pending: false })), ...own]
  }, [messagesQuery.data, pending, me])

  const groups = useMemo<DayGroup[]>(() => {
    const out: DayGroup[] = []
    for (const message of rendered) {
      const key = dayKey(message.createdAt)
      const last = out[out.length - 1]
      if (last && last.key === key) {
        last.items.push(message)
      } else {
        out.push({ key, label: dayLabel(message.createdAt), items: [message] })
      }
    }
    return out
  }, [rendered])

  // ---- auto-scroll: follow new messages only when already near the bottom ----
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const stickRef = useRef(true)

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onScroll = () => {
      stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < AUTO_STICK_PX
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [])

  const loaded = messagesQuery.isSuccess
  useEffect(() => {
    const el = scrollRef.current
    if (!el || !loaded) return
    stickRef.current = true
    el.scrollTop = el.scrollHeight
  }, [loaded])

  const renderedCount = rendered.length
  useEffect(() => {
    const el = scrollRef.current
    if (!el || !stickRef.current) return
    el.scrollTop = el.scrollHeight
  }, [renderedCount])

  // ---- composer ----
  const [draft, setDraft] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const trimmedDraft = draft.trim()
  const overLimit = draft.length > MAX_BODY
  const canSend = trimmedDraft.length > 0 && !overLimit

  const submitDraft = useCallback(() => {
    if (!canSend) return
    setDraft('')
    textareaRef.current?.focus()
    void sendMessage(trimmedDraft)
  }, [canSend, sendMessage])

  // The channel genuinely does not exist (or is archived) — dead end avoided.
  if (channelsQuery.isSuccess && !channel) {
    return (
      <div className="flex h-full min-h-0 flex-1 flex-col">
        <div className="flex flex-1 items-center justify-center p-6">
          <EmptyState
            icon={Hash}
            title="Channel not found"
            description="It may have been archived, or it belongs to a different workspace."
            action={{ label: 'Back to chats', onClick: () => router.go('/app/chats') }}
          />
        </div>
      </div>
    )
  }

  const statusTitle =
    socketStatus === 'live'
      ? 'Realtime connected'
      : socketStatus === 'retry'
        ? 'Reconnecting to chat…'
        : socketStatus === 'polling'
          ? 'Live via polling'
          : 'Connecting to chat…'

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      {/* ---- Header ---- */}
      <header className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2.5 sm:gap-3 sm:px-5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent" aria-hidden="true">
          <Hash className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-[0.9375rem] font-semibold tracking-tight text-foreground">
              #{displayName}
            </h1>
            {presence !== null && presence > 0 && (
              <span
                className="hidden items-center sm:inline-flex"
                title={`${presence} socket connection${presence === 1 ? '' : 's'} in this channel`}
              >
                <span className="noema-chip">
                  <Users className="h-3 w-3" aria-hidden="true" />
                  {presence} online
                </span>
              </span>
            )}
          </div>

          {editingTopic ? (
            <form
              className="mt-0.5 flex items-center gap-1"
              onSubmit={(e) => {
                e.preventDefault()
                if (updateTopicMutation.isPending) return
                updateTopicMutation.mutate(topicDraft.trim())
              }}
            >
              <Input
                value={topicDraft}
                onChange={(e) => setTopicDraft(e.target.value)}
                maxLength={MAX_TOPIC}
                autoFocus
                aria-label="Channel topic"
                className="noema-field h-7 flex-1 text-xs"
                placeholder="What is this channel about?"
              />
              <Button
                type="submit"
                variant="ghost"
                size="icon"
                className="noema-press h-8 w-8"
                disabled={updateTopicMutation.isPending}
                aria-label="Save topic"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="noema-press h-8 w-8"
                onClick={() => setEditingTopic(false)}
                aria-label="Cancel editing topic"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </form>
          ) : (
            <div className="mt-0.5 flex min-w-0 items-center gap-1">
              <p className="truncate text-xs text-muted-foreground">
                {channel?.topic || (canEditTopic ? 'Add a topic…' : 'No topic set')}
              </p>
              {canEditTopic && (
                <button
                  type="button"
                  onClick={() => {
                    setTopicDraft(channel?.topic ?? '')
                    setEditingTopic(true)
                  }}
                  className="noema-press flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent/70 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text"
                  aria-label="Edit channel topic"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {/* Workspace members — everyone can join every channel. */}
          <span className="hidden items-center -space-x-1.5 md:flex" aria-label={`${members.length} workspace members`}>
            {members.slice(0, 4).map((m) => (
              <span
                key={m.userId}
                title={m.name ?? m.email}
                className="flex h-7 w-7 items-center justify-center rounded-full text-[0.625rem] font-semibold text-white shadow-sm ring-2 ring-background"
                style={{ backgroundColor: m.avatarColor }}
                aria-hidden="true"
              >
                {initials(m.name ?? m.email)}
              </span>
            ))}
            {members.length > 4 && (
              <span
                className="flex h-7 w-7 items-center justify-center rounded-full bg-accent text-[0.625rem] font-semibold text-muted-foreground ring-2 ring-background"
                aria-hidden="true"
              >
                +{members.length - 4}
              </span>
            )}
          </span>

          {/* Realtime connection — subtle dot, top right. */}
          <span className="flex items-center gap-1.5" title={statusTitle}>
            <span
              className={cn(
                'h-2 w-2 shrink-0 rounded-full transition-colors duration-300',
                socketStatus === 'live' ? 'bg-brand noema-pulse' : 'bg-muted-foreground/40'
              )}
              aria-hidden="true"
            />
            <span className="sr-only">{statusTitle}</span>
          </span>

          {/* Channel switcher — the mobile path to other channels. */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                className="noema-press h-11 gap-1.5 px-2.5 lg:h-9"
                aria-label="Switch channel"
              >
                <Hash className="h-4 w-4" aria-hidden="true" />
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>Channels</DropdownMenuLabel>
              {channels.map((c) => (
                <DropdownMenuItem
                  key={c.id}
                  onClick={() => router.go(`/app/chats/${c.id}`)}
                  className={c.id === channelId ? 'text-brand-text' : undefined}
                >
                  <Hash className="h-4 w-4" aria-hidden="true" />
                  <span className="truncate">{c.name}</span>
                  {c.id === channelId && (
                    <Check className="ml-auto h-4 w-4" aria-hidden="true" />
                  )}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => router.go('/app/chats?new=1')}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                New channel
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Button
            variant="ghost"
            size="icon"
            className="noema-press h-11 w-11 lg:h-9 lg:w-9"
            onClick={() => router.go('/app/chats')}
            aria-label="Close channel"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </Button>
        </div>
      </header>

      {/* ---- Transcript ---- */}
      <div ref={scrollRef} className="noema-scroll min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-col px-4 py-4 sm:px-6" aria-live="polite">
          {messagesQuery.isLoading ? (
            <LoadingRows rows={4} />
          ) : messagesQuery.isError ? (
            <ErrorNote
              message="Could not load messages."
              onRetry={() => void messagesQuery.refetch()}
            />
          ) : rendered.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <NoemaMascot size={56} />
              <p className="text-sm font-semibold text-foreground">
                This is the very beginning of #{displayName}
              </p>
              <p className="max-w-sm text-xs leading-relaxed text-muted-foreground">
                Say hello — messages here stay part of your workspace memory, searchable alongside
                everything else.
              </p>
            </div>
          ) : (
            groups.map((group) => (
              <section key={group.key} className="flex flex-col gap-1">
                <div className="flex items-center justify-center py-2.5">
                  <span className="noema-chip noema-count">{group.label}</span>
                </div>
                {group.items.map((message, index) => (
                  <MessageRow
                    key={message.id}
                    message={message}
                    mine={myId !== null && message.userId === myId}
                    collapsed={index > 0 && group.items[index - 1].userId === message.userId}
                  />
                ))}
              </section>
            ))
          )}
        </div>
      </div>

      {/* ---- Composer ---- */}
      <div className="shrink-0 px-3 pb-3 pt-1 sm:px-5 sm:pb-4">
        <div className="mx-auto w-full max-w-3xl">
          <form
            className="noema-heroline flex items-end gap-2 p-2"
            onSubmit={(e) => {
              e.preventDefault()
              submitDraft()
            }}
          >
            <Textarea
              ref={textareaRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                // Enter sends, Shift+Enter adds a newline.
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  submitDraft()
                }
              }}
              rows={1}
              placeholder={`Message #${displayName}`}
              aria-label={`Message channel ${displayName}`}
              className="max-h-[8.25rem] min-h-11 resize-none border-0 bg-transparent p-2.5 text-sm leading-relaxed shadow-none focus-visible:border-transparent focus-visible:ring-0 dark:bg-transparent"
            />
            <button
              type="submit"
              className="btn-3d noema-press h-11 w-11 shrink-0"
              disabled={!canSend}
              aria-label="Send message"
            >
              <SendHorizontal className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">Send message</span>
            </button>
          </form>
          <div className="mt-1.5 flex items-center justify-between gap-3 px-1">
            <p className="hidden text-[0.6875rem] text-muted-foreground sm:block">
              Be kind — this channel is part of your workspace memory.
            </p>
            {draft.length >= COUNTER_THRESHOLD && (
              <span
                className={cn(
                  'noema-count text-[0.6875rem]',
                  overLimit ? 'text-destructive' : 'text-muted-foreground'
                )}
              >
                {overLimit
                  ? `${draft.length - MAX_BODY} characters over the limit`
                  : `${MAX_BODY - draft.length} characters left`}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Message row
// ---------------------------------------------------------------------------

function MessageRow({
  message,
  mine,
  collapsed,
}: {
  message: RenderedMessage
  mine: boolean
  collapsed: boolean
}) {
  const reduced = useReducedMotion()
  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: EASE }}
      className={cn('flex items-start gap-2.5', message.pending && 'opacity-60')}
    >
      {collapsed ? (
        <span className="w-8 shrink-0" aria-hidden="true" />
      ) : (
        <span
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[0.6875rem] font-semibold text-white shadow-sm"
          style={{ backgroundColor: message.authorColor }}
          aria-hidden="true"
        >
          {initials(message.authorName)}
        </span>
      )}
      <div className="min-w-0">
        {!collapsed && (
          <p className="mb-0.5 flex items-baseline gap-2">
            <span className="text-[0.8125rem] font-semibold text-foreground">
              {message.authorName}
            </span>
            <span className="noema-count text-[0.6875rem] text-muted-foreground">
              {message.pending ? 'Sending…' : timeLabel(message.createdAt)}
            </span>
          </p>
        )}
        <div className="noema-bubble" data-mine={mine ? 'true' : undefined}>
          <p className="whitespace-pre-wrap break-words">{message.body}</p>
        </div>
      </div>
    </motion.div>
  )
}
