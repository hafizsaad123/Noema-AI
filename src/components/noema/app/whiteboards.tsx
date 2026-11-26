// Whiteboards — FigJam-style boards for the workspace. List with template
// starters, search, rename/duplicate/delete, and a deep-link create flow.
'use client'

import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { format, formatDistanceToNow } from 'date-fns'
import { toast } from 'sonner'
import {
  ChevronDown,
  Copy,
  ListChecks,
  MoreHorizontal,
  Network,
  Pencil,
  Plus,
  Presentation,
  Route,
  Search,
  StickyNote,
  Trash2,
} from 'lucide-react'

import { useRouter } from '@/app/router'
import { api, jsonBody, ApiError } from '@/lib/noema/client'
import { EmptyState, ErrorNote, LoadingRows } from '@/components/noema/shared/states'
import { Stagger, StaggerItem } from '@/components/noema/shared/motion'
import { PageHeader, PageToolbar } from '@/components/noema/shared/page'
import { NoemaMascot } from '@/components/noema/shared/logo'
import type { WbTemplateKey } from '@/components/noema/app/whiteboard-types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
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
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

interface WhiteboardSummary {
  id: string
  title: string
  createdAt: string
  updatedAt: string
}

interface CreatePayload {
  title?: string
  template?: WbTemplateKey
  data?: string
}

const TEMPLATES: { key: WbTemplateKey; name: string; description: string; icon: typeof Network }[] = [
  { key: 'org-chart', name: 'Organizational Chart', description: 'Visualize your team structure', icon: Network },
  { key: 'action-plan', name: 'Action Plan', description: 'Turn goals into steps', icon: ListChecks },
  { key: 'journey', name: 'Customer Journey Map', description: 'Optimize every touchpoint', icon: Route },
]

function timeAgo(iso: string): string {
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true })
  } catch {
    return ''
  }
}

function createdOn(iso: string): string {
  try {
    return format(new Date(iso), 'MMM d, yyyy')
  } catch {
    return ''
  }
}

export function WhiteboardsView() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [renameTarget, setRenameTarget] = useState<WhiteboardSummary | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<WhiteboardSummary | null>(null)

  const boardsQuery = useQuery({
    queryKey: ['noema-whiteboards'],
    queryFn: () => api<{ whiteboards: WhiteboardSummary[] }>('/api/whiteboards'),
  })

  const invalidateLists = () => {
    void queryClient.invalidateQueries({ queryKey: ['noema-whiteboards'] })
    void queryClient.invalidateQueries({ queryKey: ['shell-boards'] })
  }

  const createMutation = useMutation({
    mutationFn: (payload: CreatePayload) =>
      api<{ id: string }>('/api/whiteboards', jsonBody(payload)),
    onSuccess: (res) => {
      toast.success('Whiteboard created')
      invalidateLists()
      router.go(`/app/whiteboards/${res.id}`)
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not create the whiteboard.')
    },
  })

  // Deep link: /app/whiteboards?new=1 (shell quick actions, command palette)
  // creates a blank board immediately and routes into the editor.
  const wantsNew = router.query.get('new') === '1'
  const newFiredRef = useRef(false)
  useEffect(() => {
    if (wantsNew && !newFiredRef.current) {
      newFiredRef.current = true
      createMutation.mutate({})
      router.go('/app/whiteboards', { replace: true })
    }
  }, [wantsNew])

  const renameMutation = useMutation({
    mutationFn: (payload: { id: string; title: string }) =>
      api(`/api/whiteboards/${payload.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: payload.title }),
      }),
    onSuccess: () => {
      toast.success('Whiteboard renamed')
      setRenameTarget(null)
      invalidateLists()
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not rename the whiteboard.')
    },
  })

  const duplicateMutation = useMutation({
    mutationFn: async (wb: WhiteboardSummary) => {
      // Fetch the full scene first, then create a copy carrying the same data.
      const detail = await api<{ whiteboard: { data: string } }>(`/api/whiteboards/${wb.id}`)
      return api<{ id: string }>('/api/whiteboards', jsonBody({
        title: `${wb.title} (copy)`.slice(0, 120),
        data: detail.whiteboard.data,
      }))
    },
    onSuccess: () => {
      toast.success('Whiteboard duplicated')
      invalidateLists()
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not duplicate the whiteboard.')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api(`/api/whiteboards/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Whiteboard deleted')
      setDeleteTarget(null)
      invalidateLists()
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not delete the whiteboard.')
    },
  })

  const boards = boardsQuery.data?.whiteboards ?? []
  const query = search.trim().toLowerCase()
  const filtered = query ? boards.filter((b) => b.title.toLowerCase().includes(query)) : boards

  const openRename = (wb: WhiteboardSummary) => {
    setRenameTarget(wb)
    setRenameValue(wb.title)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Whiteboards"
        title="Infinite canvas for thinking"
        description="Map ideas, plans and systems visually — every board lives in your workspace."
        actions={
          <div className="flex items-stretch">
            <button
              type="button"
              className="btn-3d noema-press flex items-center gap-1.5 px-4 text-sm"
              onClick={() => createMutation.mutate({})}
              disabled={createMutation.isPending}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Whiteboard
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="btn-3d noema-press px-2"
                  aria-label="More creation options"
                  disabled={createMutation.isPending}
                >
                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onClick={() => createMutation.mutate({})}>
                  <StickyNote className="h-4 w-4" aria-hidden="true" /> New blank board
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>From template</DropdownMenuLabel>
                {TEMPLATES.map((t) => (
                  <DropdownMenuItem key={t.key} onClick={() => createMutation.mutate({ template: t.key, title: t.name })}>
                    <t.icon className="h-4 w-4" aria-hidden="true" /> {t.name}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        }
      />

      {/* Template starters */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {TEMPLATES.map((t) => (
          <button
            key={t.key}
            type="button"
            className="noema-card noema-lift noema-press group flex items-start gap-3 p-4 text-left"
            onClick={() => createMutation.mutate({ template: t.key, title: t.name })}
            disabled={createMutation.isPending}
            aria-label={`Create a ${t.name} whiteboard`}
          >
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent transition-colors duration-200 group-hover:bg-brand-soft/70"
              aria-hidden="true"
            >
              <t.icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-foreground">{t.name}</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{t.description}</span>
            </span>
          </button>
        ))}
      </div>

      <PageToolbar>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search whiteboards"
            className="pl-8"
            aria-label="Search whiteboards"
          />
        </div>
        {boards.length > 0 && (
          <p className="noema-count hidden text-xs text-muted-foreground sm:block">
            {filtered.length} of {boards.length} {boards.length === 1 ? 'board' : 'boards'}
          </p>
        )}
      </PageToolbar>

      {boardsQuery.isLoading ? (
        <LoadingRows rows={5} />
      ) : boardsQuery.isError ? (
        <ErrorNote message="Could not load whiteboards." onRetry={() => void boardsQuery.refetch()} />
      ) : boards.length === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-border bg-muted/40 px-6 py-16 text-center">
          <NoemaMascot size={72} />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-foreground">Your thinking canvas — create your first board</p>
            <p className="mx-auto max-w-sm text-sm leading-relaxed text-muted-foreground">
              Sticky notes, shapes and free text on an infinite canvas. Start blank or from a template above.
            </p>
          </div>
          <button
            type="button"
            className="btn-3d noema-press flex items-center gap-1.5 px-4 text-sm"
            onClick={() => createMutation.mutate({})}
            disabled={createMutation.isPending}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Whiteboard
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No matching boards"
          description="Try a different search, or create a new whiteboard."
        />
      ) : (
        <div className="noema-panel p-2">
          <Stagger className="flex flex-col gap-1" gap={0.05} y={10}>
            {filtered.map((wb) => (
              <StaggerItem key={wb.id} className="noema-row group">
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent transition-colors duration-200 group-hover:bg-brand-soft/70"
                  aria-hidden="true"
                >
                  <Presentation className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                </span>
                <button
                  type="button"
                  onClick={() => router.go(`/app/whiteboards/${wb.id}`)}
                  className="flex min-w-0 flex-1 items-baseline gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text"
                  aria-label={`Open ${wb.title}`}
                >
                  <span className="min-w-0 flex-1 truncate text-sm font-medium transition-colors duration-150 group-hover:text-brand-text">
                    {wb.title}
                  </span>
                  <span className="noema-count hidden shrink-0 text-xs text-muted-foreground sm:inline">
                    {timeAgo(wb.updatedAt)}
                  </span>
                  <span className="noema-count hidden w-24 shrink-0 text-xs text-muted-foreground md:inline">
                    {createdOn(wb.createdAt)}
                  </span>
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="noema-press h-8 w-8 shrink-0 text-muted-foreground opacity-100 transition-opacity duration-150 focus-visible:opacity-100 data-[state=open]:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                      aria-label={`Options for ${wb.title}`}
                    >
                      <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-44">
                    <DropdownMenuItem onClick={() => router.go(`/app/whiteboards/${wb.id}`)}>
                      <Presentation className="h-4 w-4" aria-hidden="true" /> Open
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => openRename(wb)}>
                      <Pencil className="h-4 w-4" aria-hidden="true" /> Rename
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => duplicateMutation.mutate(wb)}
                      disabled={duplicateMutation.isPending}
                    >
                      <Copy className="h-4 w-4" aria-hidden="true" /> Duplicate
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      onClick={() => setDeleteTarget(wb)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" /> Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </StaggerItem>
            ))}
          </Stagger>
        </div>
      )}

      {/* Rename dialog */}
      <Dialog open={!!renameTarget} onOpenChange={(open) => !open && setRenameTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Rename whiteboard</DialogTitle>
            <DialogDescription>Give this board a clearer name.</DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              if (!renameTarget || !renameValue.trim() || renameMutation.isPending) return
              renameMutation.mutate({ id: renameTarget.id, title: renameValue.trim() })
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="wb-rename">Name</Label>
              <Input
                id="wb-rename"
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                maxLength={120}
                required
                autoFocus
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRenameTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!renameValue.trim() || renameMutation.isPending}>
                {renameMutation.isPending ? 'Saving…' : 'Save'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation (soft delete) */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this whiteboard?</AlertDialogTitle>
            <AlertDialogDescription>
              “{deleteTarget?.title}” will be moved to trash. The board stops appearing in your workspace.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteMutation.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={deleteMutation.isPending}
              onClick={(e) => {
                e.preventDefault()
                if (deleteTarget) deleteMutation.mutate(deleteTarget.id)
              }}
            >
              {deleteMutation.isPending ? 'Deleting…' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
