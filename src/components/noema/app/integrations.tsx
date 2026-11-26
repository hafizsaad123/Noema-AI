// Integrations — a hub for connecting Noema to the outside world.
//
// The Connectors tab is backed by the database: built-in rows mirror real
// pipeline capabilities (web-research genuinely gates the Research workflow)
// and users can register custom connectors that Noema AI receives as context.
// The MCP servers tab registers Model Context Protocol endpoints and probes
// them with a standard initialize handshake. Only what actually works is
// presented as connectable.
'use client'

import { useState } from 'react'
import type { ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { motion, useReducedMotion } from 'framer-motion'
import { formatDistanceToNow } from 'date-fns'
import { toast } from 'sonner'
import {
  BarChart3,
  Cable,
  Calendar,
  Download,
  Globe,
  Link2,
  Loader2,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Plug,
  Plus,
  Puzzle,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { useSessionStore } from '@/app/session-store'
import { api, jsonBody, ApiError } from '@/lib/noema/client'
import { Reveal, SPRING_POP, Stagger, StaggerItem } from '@/components/noema/shared/motion'
import { PageHeader } from '@/components/noema/shared/page'
import {
  EmptyState,
  ErrorNote,
  LoadingRows,
} from '@/components/noema/shared/states'
import type {
  IntegrationData,
  McpServerData,
} from '@/components/noema/shared/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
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

/** v4 field treatment — white card input with the v5 gold field glow. */
const FIELD_CLASS =
  'noema-field h-10 rounded-xl border-input bg-card px-3.5 shadow-sm focus-visible:outline-none'

/** Wraps a switch so it springs with SPRING_POP whenever its state flips. */
function PopSwitch({ on, children }: { on: boolean; children: ReactNode }) {
  const reduced = useReducedMotion()
  return (
    <motion.span
      className="inline-flex"
      initial={false}
      animate={reduced ? undefined : on ? 'on' : 'off'}
      variants={{
        on: { scale: [1, 1.09, 1] },
        off: { scale: [1, 0.93, 1] },
      }}
      transition={SPRING_POP}
    >
      {children}
    </motion.span>
  )
}

/** A small success check that draws itself — used for verified connections. */
function DrawnCheck({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M5 13l4 4L19 7"
        stroke="currentColor"
        strokeWidth={2.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="noema-draw"
      />
    </svg>
  )
}

function timeAgo(iso: string): string {
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true })
  } catch {
    return ''
  }
}

/** Shorten probe errors so toasts stay readable. */
function briefError(message: string | null): string {
  const text = (message ?? 'no response').trim()
  return text.length > 90 ? `${text.slice(0, 90)}…` : text
}

/** Category meta shared by the connectors tab and its forms. */
const CONNECTOR_CATEGORIES = [
  'Research',
  'Capture',
  'Import',
  'Communication',
  'Meetings',
  'Analytics',
  'Other',
] as const

const CATEGORY_ICONS: Record<string, LucideIcon> = {
  Research: Globe,
  Capture: Link2,
  Import: Download,
  Communication: MessageSquare,
  Meetings: Calendar,
  Analytics: BarChart3,
  Other: Puzzle,
}

export function IntegrationsView() {
  const [tab, setTab] = useState('connectors')

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace"
        title="Integrations"
        description="Connect Noema AI to the outside world. Built-in connectors control real behavior, custom connectors register external systems as context, and MCP servers extend Noema AI with external tools."
      />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="noema-seg h-auto w-full justify-start sm:w-auto">
          <TabsTrigger
            value="connectors"
            className="h-auto gap-1.5 rounded-full px-3.5 py-1.5 text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[0_1px_2px_rgba(22,22,29,0.1),0_2px_6px_-2px_rgba(22,22,29,0.08)]"
          >
            <Puzzle className="h-3.5 w-3.5" aria-hidden="true" /> Connectors
          </TabsTrigger>
          <TabsTrigger
            value="mcp"
            className="h-auto gap-1.5 rounded-full px-3.5 py-1.5 text-muted-foreground data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-[0_1px_2px_rgba(22,22,29,0.1),0_2px_6px_-2px_rgba(22,22,29,0.08)]"
          >
            <Cable className="h-3.5 w-3.5" aria-hidden="true" /> MCP servers
          </TabsTrigger>
        </TabsList>
        <TabsContent value="connectors" className="mt-6">
          <ConnectorsTab />
        </TabsContent>
        <TabsContent value="mcp" className="mt-6">
          <McpServersTab />
        </TabsContent>
      </Tabs>
    </div>
  )
}

/* ---------------------------------------------------------------------------
 * Connectors — real, database-backed services. Built-ins control pipeline
 * behavior; custom connectors are registered as Noema AI context.
 * ------------------------------------------------------------------------- */

function ConnectorsTab() {
  const queryClient = useQueryClient()
  const session = useSessionStore((s) => s.session)
  const workspaceId = session?.activeWorkspaceId ?? ''

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<IntegrationData | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<IntegrationData | null>(null)

  const connectorsQuery = useQuery({
    queryKey: ['integrations', workspaceId],
    queryFn: () =>
      api<{ integrations: IntegrationData[] }>(
        `/api/integrations${workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : ''}`,
      ),
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['integrations', workspaceId] })
  }

  const toggleMutation = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      api<IntegrationData>(`/api/integrations/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      }),
    onSuccess: (res) => {
      invalidate()
      if (res.enabled) {
        toast.success(`${res.name} connected`)
      } else if (res.controlsPipeline) {
        toast.success(`${res.name} disconnected`, {
          description: 'Research tasks will run workspace-only.',
        })
      } else {
        toast.success(`${res.name} disconnected`)
      }
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : 'Could not update the connector.',
      )
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api(`/api/integrations/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Connector removed')
      setDeleteTarget(null)
      invalidate()
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : 'Could not remove the connector.',
      )
    },
  })

  const openCreate = () => {
    setEditing(null)
    setDialogOpen(true)
  }

  const openEdit = (connector: IntegrationData) => {
    if (connector.source !== 'custom') return
    setEditing(connector)
    setDialogOpen(true)
  }

  const connectors = connectorsQuery.data?.integrations ?? []
  const builtin = connectors.filter((c) => c.source === 'builtin')
  const custom = connectors.filter((c) => c.source === 'custom')

  return (
    <div className="space-y-5">
      {/* Intro panel */}
      <Reveal className="noema-panel noema-topline flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="max-w-2xl">
          <p className="noema-label">Services &amp; connectors</p>
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            Switching a connector off changes what Noema AI actually does —
            disconnecting Web research makes Research tasks fall back to your
            workspace knowledge. Custom connectors are described to Noema AI as
            connected systems.
          </p>
        </div>
        <Button onClick={openCreate} className="noema-ripple shrink-0">
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add connector
        </Button>
      </Reveal>

      {connectorsQuery.isLoading ? (
        <LoadingRows rows={3} />
      ) : connectorsQuery.isError ? (
        <ErrorNote
          message={
            connectorsQuery.error instanceof Error
              ? connectorsQuery.error.message
              : 'Could not load connectors.'
          }
          onRetry={() => void connectorsQuery.refetch()}
        />
      ) : (
        <>
          {/* Built-in connectors */}
          {builtin.length > 0 && (
            <section aria-labelledby="builtin-connectors">
              <div className="mb-2.5 flex items-center gap-2 px-1">
                <h2 id="builtin-connectors" className="noema-label">
                  Built-in
                </h2>
                <span className="noema-count text-xs text-muted-foreground">
                  {builtin.length}
                </span>
              </div>
              <Stagger as="ul" className="grid gap-3" gap={0.05}>
                {builtin.map((connector) => (
                  <StaggerItem as="li" key={connector.id}>
                    <ConnectorRow
                      connector={connector}
                      toggling={
                        toggleMutation.isPending &&
                        toggleMutation.variables?.id === connector.id
                      }
                      onToggle={(enabled) =>
                        toggleMutation.mutate({ id: connector.id, enabled })
                      }
                      onEdit={() => openEdit(connector)}
                      onDelete={() => setDeleteTarget(connector)}
                    />
                  </StaggerItem>
                ))}
              </Stagger>
            </section>
          )}

          {/* Custom connectors */}
          <section aria-labelledby="custom-connectors">
            <div className="mb-2.5 flex items-center gap-2 px-1">
              <h2 id="custom-connectors" className="noema-label">
                Custom
              </h2>
              <span className="noema-count text-xs text-muted-foreground">
                {custom.length}
              </span>
            </div>
            {custom.length === 0 ? (
              <EmptyState
                icon={Plug}
                title="No custom connectors yet"
                description="Register an external system — a dashboard, wiki or pipeline — and Noema AI will know it exists as context."
                action={{ label: 'Add connector', onClick: openCreate }}
              />
            ) : (
              <Stagger as="ul" className="grid gap-3" gap={0.05}>
                {custom.map((connector) => (
                  <StaggerItem as="li" key={connector.id}>
                    <ConnectorRow
                      connector={connector}
                      toggling={
                        toggleMutation.isPending &&
                        toggleMutation.variables?.id === connector.id
                      }
                      onToggle={(enabled) =>
                        toggleMutation.mutate({ id: connector.id, enabled })
                      }
                      onEdit={() => openEdit(connector)}
                      onDelete={() => setDeleteTarget(connector)}
                    />
                  </StaggerItem>
                ))}
              </Stagger>
            )}
          </section>

          {/* Honesty note */}
          <Reveal className="rounded-2xl border border-dashed border-border bg-card/60 p-5">
            <div className="flex items-start gap-3">
              <Sparkles
                className="mt-0.5 h-4 w-4 shrink-0 text-brand-text"
                aria-hidden="true"
              />
              <p className="text-sm leading-relaxed text-muted-foreground">
                Noema AI is fully useful without any external service — capture,
                processing, search, answers and agent workflows are built in.
                Everything listed here reflects what is genuinely wired in this
                deployment.
              </p>
            </div>
          </Reveal>
        </>
      )}

      {/* Add / edit dialog (custom connectors only) */}
      <ConnectorDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        connector={editing}
      />

      {/* Delete confirmation */}
      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent className="rounded-2xl bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle>
              Remove “{deleteTarget?.name}”?
            </AlertDialogTitle>
            <AlertDialogDescription>
              The connector will be deregistered from this workspace. Noema AI
              will no longer receive it as context.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={deleteMutation.isPending}
              onClick={(e) => {
                e.preventDefault()
                if (deleteTarget) deleteMutation.mutate(deleteTarget.id)
              }}
            >
              {deleteMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              )}
              Remove connector
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

/** One connector card — icon tile, identity, live state, and the real switch. */
function ConnectorRow({
  connector,
  toggling,
  onToggle,
  onEdit,
  onDelete,
}: {
  connector: IntegrationData
  toggling: boolean
  onToggle: (enabled: boolean) => void
  onEdit: () => void
  onDelete: () => void
}) {
  const Icon = CATEGORY_ICONS[connector.category] ?? Puzzle
  const connected = connector.enabled
  const isCustom = connector.source === 'custom'

  return (
    <article className="noema-card noema-sheen group flex flex-col gap-4 p-5 sm:flex-row sm:items-start">
      {/* Identity */}
      <div className="flex min-w-0 flex-1 items-start gap-3.5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-accent text-foreground transition-transform duration-300 group-hover:scale-105">
          <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <p className="text-sm font-semibold leading-snug text-foreground">
              {connector.name}
            </p>
            <span className="noema-chip" data-tone={isCustom ? undefined : 'brand'}>
              {isCustom ? 'Custom' : 'Built-in'}
            </span>
            <span
              className="inline-flex items-center gap-1.5 text-xs font-medium"
              title={connector.alwaysOn ? 'Part of the core system' : undefined}
            >
              {connected && !toggling ? (
                <DrawnCheck className="h-3.5 w-3.5 shrink-0 text-success" />
              ) : (
                <span
                  className="noema-dot"
                  data-tone={connected ? 'success' : 'muted'}
                  data-pulse={toggling ? 'true' : undefined}
                  aria-hidden="true"
                />
              )}
              <span className="text-muted-foreground">
                {connector.alwaysOn ? 'Always on' : connected ? 'Connected' : 'Disconnected'}
              </span>
            </span>
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            {connector.description}
          </p>
          {isCustom && connector.url && (
            <p
              className="noema-count mt-1 truncate text-xs text-muted-foreground"
              title={connector.url}
            >
              {connector.url}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {connector.capabilities.map((capability) => (
              <span key={capability} className="noema-chip">
                {capability}
              </span>
            ))}
          </div>
          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
            Used by {connector.usedBy.join(' · ')}
          </p>
          {connector.controlsPipeline && !connected && (
            <p className="mt-3 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2 text-xs leading-relaxed text-warning">
              While this is off, Research tasks skip the web and run
              workspace-only.
            </p>
          )}
        </div>
      </div>

      {/* Controls */}
      <div className="flex shrink-0 items-center gap-2.5 sm:pt-0.5">
        {connector.alwaysOn ? (
          <span className="text-xs text-muted-foreground">Always on</span>
        ) : (
          <>
            <PopSwitch on={connected}>
              <Switch
                id={`connector-enabled-${connector.id}`}
                checked={connected}
                disabled={toggling}
                onCheckedChange={onToggle}
              />
            </PopSwitch>
            <Label
              htmlFor={`connector-enabled-${connector.id}`}
              className="text-xs font-medium text-muted-foreground"
            >
              {connected ? 'On' : 'Off'}
            </Label>
          </>
        )}
        {isCustom && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 shrink-0 text-muted-foreground"
                aria-label={`Options for ${connector.name}`}
              >
                <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-36 rounded-xl">
              <DropdownMenuItem onClick={onEdit}>
                <Pencil className="h-4 w-4" aria-hidden="true" /> Edit
              </DropdownMenuItem>
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onClick={onDelete}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" /> Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </article>
  )
}

interface ConnectorFormErrors {
  name?: string
  url?: string
}

/** Shared add/edit dialog for custom connectors. `connector === null` = create. */
function ConnectorDialog({
  open,
  onOpenChange,
  connector,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  connector: IntegrationData | null
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-2xl bg-card sm:max-w-md">
        {/* Mounting a fresh form on open keeps its state naturally reset. */}
        {open && (
          <ConnectorForm connector={connector} onDone={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  )
}

function ConnectorForm({
  connector,
  onDone,
}: {
  connector: IntegrationData | null
  onDone: () => void
}) {
  const queryClient = useQueryClient()
  const session = useSessionStore((s) => s.session)
  const workspaceId = session?.activeWorkspaceId ?? ''

  const [name, setName] = useState(connector?.name ?? '')
  const [category, setCategory] = useState<string>('Other')
  const [description, setDescription] = useState(connector?.description ?? '')
  const [url, setUrl] = useState(connector?.url ?? '')
  const [errors, setErrors] = useState<ConnectorFormErrors>({})

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['integrations', workspaceId] })
  }

  const saveMutation = useMutation({
    mutationFn: () => {
      if (connector) {
        return api<IntegrationData>(`/api/integrations/${connector.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: name.trim(),
            description: description.trim(),
            url: url.trim(),
          }),
        })
      }
      return api<IntegrationData>(
        '/api/integrations',
        jsonBody({
          workspaceId: workspaceId || undefined,
          name: name.trim(),
          category,
          description: description.trim(),
          url: url.trim(),
        }),
      )
    },
    onSuccess: (res) => {
      invalidate()
      toast.success(
        connector
          ? `${res.name} updated`
          : `${res.name} added — Noema AI now receives it as context`,
      )
      onDone()
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : 'Could not save the connector.',
      )
    },
  })

  const validate = (): boolean => {
    const next: ConnectorFormErrors = {}
    if (!name.trim()) next.name = 'Name is required.'
    else if (name.trim().length > 60)
      next.name = 'Name must be at most 60 characters.'
    if (url.trim() && !/^https?:\/\//i.test(url.trim()))
      next.url = 'URL must start with http:// or https://.'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const submit = () => {
    if (saveMutation.isPending) return
    if (!validate()) return
    saveMutation.mutate()
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {connector ? `Edit ${connector.name}` : 'Add a custom connector'}
        </DialogTitle>
        <DialogDescription>
          {connector
            ? 'Changes apply immediately. Noema AI receives the updated description as context.'
            : 'Register an external system. Noema AI will know it exists and what it does — it cannot call it directly.'}
        </DialogDescription>
      </DialogHeader>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="connector-name" className="text-sm font-medium">
            Name
          </Label>
          <Input
            id="connector-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Analytics warehouse"
            autoFocus
            aria-invalid={!!errors.name}
            required
            className={FIELD_CLASS}
          />
          {errors.name && <p className="text-xs text-destructive">{errors.name}</p>}
        </div>

        {!connector && (
          <div className="space-y-2">
            <Label htmlFor="connector-category" className="text-sm font-medium">
              Category
            </Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger
                id="connector-category"
                className="h-10 w-full rounded-xl bg-card shadow-sm"
              >
                <SelectValue placeholder="Pick a category" />
              </SelectTrigger>
              <SelectContent>
                {CONNECTOR_CATEGORIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="connector-description" className="text-sm font-medium">
            Description{' '}
            <span className="font-normal text-muted-foreground">
              (optional, {description.length}/200)
            </span>
          </Label>
          <Input
            id="connector-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What this system does, in one line"
            maxLength={200}
            className={FIELD_CLASS}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="connector-url" className="text-sm font-medium">
            URL{' '}
            <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Input
            id="connector-url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://example.internal"
            inputMode="url"
            aria-invalid={!!errors.url}
            className={FIELD_CLASS}
          />
          {errors.url ? (
            <p className="text-xs text-destructive">{errors.url}</p>
          ) : (
            <p className="text-xs text-muted-foreground">
              Must start with http:// or https://.
            </p>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" className="noema-ripple" disabled={saveMutation.isPending}>
            {saveMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Plug className="h-4 w-4" aria-hidden="true" />
            )}
            {connector ? 'Save changes' : 'Add connector'}
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}

/* ---------------------------------------------------------------------------
 * MCP servers — registry of Model Context Protocol endpoints with probes.
 * ------------------------------------------------------------------------- */

function McpServersTab() {
  const queryClient = useQueryClient()

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<McpServerData | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<McpServerData | null>(null)

  const serversQuery = useQuery({
    queryKey: ['noema-mcp'],
    queryFn: () => api<{ servers: McpServerData[] }>('/api/mcp'),
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['noema-mcp'] })
  }

  const toggleMutation = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      api<McpServerData>(`/api/mcp/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      }),
    onSuccess: invalidate,
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : 'Could not update the server.',
      )
    },
  })

  const checkMutation = useMutation({
    mutationFn: (id: string) =>
      api<{
        status: McpServerData['status']
        lastError: string | null
        lastCheckedAt: string | null
      }>(`/api/mcp/${id}/check`, jsonBody({})),
    onSuccess: (res) => {
      invalidate()
      if (res.status === 'connected') {
        toast.success('Server reachable')
      } else {
        toast.error(`Unreachable: ${briefError(res.lastError)}`)
      }
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : 'Could not check the server.',
      )
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api(`/api/mcp/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Server removed')
      setDeleteTarget(null)
      invalidate()
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : 'Could not remove the server.',
      )
    },
  })

  const openCreate = () => {
    setEditing(null)
    setDialogOpen(true)
  }

  const openEdit = (server: McpServerData) => {
    setEditing(server)
    setDialogOpen(true)
  }

  const servers = serversQuery.data?.servers ?? []

  return (
    <div className="space-y-5">
      {/* Intro panel */}
      <Reveal className="noema-panel noema-topline flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="max-w-2xl">
          <p className="noema-label text-brand-text">Model Context Protocol</p>
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            Register MCP servers to extend Noema AI with external tools. Noema AI
            probes each endpoint with a standard initialize handshake, and
            enabled servers are described to Noema AI as connected systems.
          </p>
        </div>
        <Button onClick={openCreate} className="noema-ripple shrink-0">
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add server
        </Button>
      </Reveal>

      {/* Server list */}
      {serversQuery.isLoading ? (
        <LoadingRows rows={3} />
      ) : serversQuery.isError ? (
        <ErrorNote
          message="Could not load MCP servers."
          onRetry={() => void serversQuery.refetch()}
        />
      ) : servers.length === 0 ? (
        <EmptyState
          icon={Plug}
          title="No MCP servers yet"
          description="Register a Model Context Protocol server to extend Noema AI with external tools."
          action={{ label: 'Add server', onClick: openCreate }}
        />
      ) : (
        <Stagger as="ul" className="grid gap-3" gap={0.05}>
          {servers.map((server) => {
            const checking =
              checkMutation.isPending && checkMutation.variables === server.id
            const toggling =
              toggleMutation.isPending &&
              toggleMutation.variables?.id === server.id
            return (
              <StaggerItem as="li" key={server.id}>
                <article className="noema-card noema-sheen group p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3.5">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-accent text-foreground transition-transform duration-300 group-hover:scale-105">
                        <Cable className="h-[18px] w-[18px]" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-semibold leading-snug text-foreground">
                            {server.name}
                          </p>
                          <ServerStatus server={server} checking={checking} />
                        </div>
                        <p
                          className="noema-count mt-1 truncate text-xs text-muted-foreground"
                          title={server.url}
                        >
                          {server.url}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={checking}
                        onClick={() => checkMutation.mutate(server.id)}
                      >
                        {checking ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        Check connection
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 shrink-0 text-muted-foreground"
                            aria-label={`Options for ${server.name}`}
                          >
                            <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-40 rounded-xl">
                          <DropdownMenuItem onClick={() => openEdit(server)}>
                            <Pencil className="h-4 w-4" aria-hidden="true" /> Edit
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-destructive focus:text-destructive"
                            onClick={() => setDeleteTarget(server)}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>

                  {server.description && (
                    <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                      {server.description}
                    </p>
                  )}

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3.5">
                    <div className="flex items-center gap-2.5">
                      <PopSwitch on={server.enabled}>
                        <Switch
                          id={`mcp-enabled-${server.id}`}
                          checked={server.enabled}
                          disabled={toggling}
                          onCheckedChange={(enabled) =>
                            toggleMutation.mutate({ id: server.id, enabled })
                          }
                        />
                      </PopSwitch>
                      <Label
                        htmlFor={`mcp-enabled-${server.id}`}
                        className="text-xs font-medium text-foreground"
                      >
                        {server.enabled ? 'Enabled' : 'Disabled'}
                      </Label>
                    </div>
                    <p className="noema-count text-xs text-muted-foreground">
                      {server.lastCheckedAt
                        ? `Checked ${timeAgo(server.lastCheckedAt)}`
                        : 'Not checked yet'}
                    </p>
                  </div>
                </article>
              </StaggerItem>
            )
          })}
        </Stagger>
      )}

      {/* Add / edit dialog */}
      <McpServerDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        server={editing}
      />

      {/* Delete confirmation */}
      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent className="rounded-2xl bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle>Remove “{deleteTarget?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              The server will be deregistered from this workspace. You can
              register it again at any time.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={deleteMutation.isPending}
              onClick={(e) => {
                e.preventDefault()
                if (deleteTarget) deleteMutation.mutate(deleteTarget.id)
              }}
            >
              {deleteMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              )}
              Remove server
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

/** Truthful status pill — the error variant surfaces the probe message on hover. */
function ServerStatus({
  server,
  checking = false,
}: {
  server: McpServerData
  checking?: boolean
}) {
  if (server.status === 'connected') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-success/25 bg-success/10 px-2.5 py-0.5 text-[11px] font-medium text-success">
        {checking ? (
          <span
            className="noema-dot"
            data-tone="success"
            data-pulse="true"
            aria-hidden="true"
          />
        ) : (
          <DrawnCheck className="h-3 w-3 shrink-0" />
        )}
        Connected
      </span>
    )
  }
  if (server.status === 'error') {
    return (
      <span
        title={
          server.lastError ??
          'Endpoint did not respond to the initialize handshake.'
        }
        className="inline-flex shrink-0 cursor-help items-center gap-1.5 rounded-full border border-destructive/25 bg-destructive/10 px-2.5 py-0.5 text-[11px] font-medium text-destructive"
      >
        <span
          className="noema-dot"
          data-tone="warning"
          data-pulse={checking ? 'true' : undefined}
          aria-hidden="true"
        />
        Unreachable
      </span>
    )
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
      <span
        className="noema-dot"
        data-tone="muted"
        data-pulse={checking ? 'true' : undefined}
        aria-hidden="true"
      />
      Disconnected
    </span>
  )
}

interface McpFormErrors {
  name?: string
  url?: string
}

/** Shared add/edit dialog. `server === null` means create mode. */
function McpServerDialog({
  open,
  onOpenChange,
  server,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  server: McpServerData | null
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-2xl bg-card sm:max-w-md">
        {/* Mounting a fresh form on open keeps its state naturally reset. */}
        {open && (
          <McpServerForm server={server} onDone={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  )
}

function McpServerForm({
  server,
  onDone,
}: {
  server: McpServerData | null
  onDone: () => void
}) {
  const queryClient = useQueryClient()

  const [name, setName] = useState(server?.name ?? '')
  const [url, setUrl] = useState(server?.url ?? '')
  const [description, setDescription] = useState(server?.description ?? '')
  const [errors, setErrors] = useState<McpFormErrors>({})

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        name: name.trim(),
        url: url.trim(),
        description: description.trim(),
      }
      return server
        ? api<McpServerData>(`/api/mcp/${server.id}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          })
        : api<McpServerData>('/api/mcp', jsonBody(payload))
    },
    onSuccess: (res) => {
      if (server) {
        // Editing an endpoint re-verifies it whenever the URL changed.
        if (url.trim() !== server.url && res.status === 'error') {
          toast.warning('Server updated, but unreachable', {
            description: briefError(res.lastError),
          })
        } else {
          toast.success('Server updated')
        }
      } else if (res.status === 'connected') {
        toast.success('Server added — reachable')
      } else if (res.status === 'error') {
        toast.warning('Server added, but unreachable', {
          description: briefError(res.lastError),
        })
      } else {
        toast.success('Server added')
      }
      void queryClient.invalidateQueries({ queryKey: ['noema-mcp'] })
      onDone()
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : 'Could not save the server.',
      )
    },
  })

  const validate = (): boolean => {
    const next: McpFormErrors = {}
    if (!name.trim()) next.name = 'Name is required.'
    else if (name.trim().length > 60)
      next.name = 'Name must be at most 60 characters.'
    if (!url.trim()) next.url = 'URL is required.'
    else if (!/^https?:\/\//i.test(url.trim()))
      next.url = 'URL must start with http:// or https://.'
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const submit = () => {
    if (saveMutation.isPending) return
    if (!validate()) return
    saveMutation.mutate()
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {server ? 'Edit MCP server' : 'Add MCP server'}
        </DialogTitle>
        <DialogDescription>
          {server
            ? 'Changes to the URL are re-verified with a fresh handshake before they are trusted.'
            : 'New servers are probed automatically right after you save.'}
        </DialogDescription>
      </DialogHeader>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="mcp-name" className="text-sm font-medium">
            Name
          </Label>
          <Input
            id="mcp-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Filesystem tools"
            autoFocus
            aria-invalid={!!errors.name}
            required
            className={FIELD_CLASS}
          />
          {errors.name && (
            <p className="text-xs text-destructive">{errors.name}</p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="mcp-url" className="text-sm font-medium">
            Server URL
          </Label>
          <Input
            id="mcp-url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://example.com/mcp"
            aria-invalid={!!errors.url}
            required
            className={FIELD_CLASS}
          />
          {errors.url ? (
            <p className="text-xs text-destructive">{errors.url}</p>
          ) : (
            <p className="text-xs text-muted-foreground">
              Must start with http:// or https://.
            </p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="mcp-description" className="text-sm font-medium">
            Description{' '}
            <span className="font-normal text-muted-foreground">
              (optional)
            </span>
          </Label>
          <Input
            id="mcp-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What this server provides"
            className={FIELD_CLASS}
          />
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" className="noema-ripple" disabled={saveMutation.isPending}>
            {saveMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Cable className="h-4 w-4" aria-hidden="true" />
            )}
            {server ? 'Save changes' : 'Add server'}
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}
