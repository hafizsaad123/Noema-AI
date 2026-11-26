// Trash — soft-deleted knowledge items with restore and permanent purge.
'use client'

import { useState } from 'react'
import { useSessionStore } from '@/app/session-store'
import { api } from '@/lib/noema/client'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Stagger, StaggerItem } from '@/components/noema/shared/motion'
import { PageHeader } from '@/components/noema/shared/page'
import { ContentTypeIcon, TYPE_LABELS } from '@/components/noema/shared/status'
import { EmptyState, ErrorNote, LoadingRows } from '@/components/noema/shared/states'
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
import { toast } from 'sonner'
import { formatDistanceToNow } from 'date-fns'
import { RotateCcw, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'

/** v5 row treatment — restrained hover: a -1px lift and a gold hairline growing on the left edge. */
const ROW_HOVER =
  'group relative transition-[background-color,translate] duration-200 hover:-translate-y-px hover:bg-accent/40 ' +
  'before:pointer-events-none before:absolute before:left-0 before:top-1/2 before:h-0 before:w-[3px] before:-translate-y-1/2 before:rounded-full ' +
  'before:bg-[linear-gradient(180deg,var(--brand),var(--brand-deep))] before:transition-[height] before:duration-200 ' +
  'hover:before:h-[55%]'

interface TrashResponse {
  items: { id: string; title: string; contentType: string; topics: string[]; deletedAt: string }[]
}

export function TrashView() {
  const queryClient = useQueryClient()
  const session = useSessionStore((s) => s.session)
  const workspaceId = session?.activeWorkspaceId ?? ''
  const [purgeTarget, setPurgeTarget] = useState<TrashResponse['items'][number] | null>(null)

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['trash', workspaceId],
    queryFn: () =>
      api<TrashResponse>(`/api/trash${workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : ''}`),
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['trash'] })
    void queryClient.invalidateQueries({ queryKey: ['knowledge'] })
    void queryClient.invalidateQueries({ queryKey: ['overview'] })
  }

  const restoreMutation = useMutation({
    mutationFn: (id: string) =>
      api(`/api/knowledge/${encodeURIComponent(id)}/restore`, { method: 'POST', body: '{}' }),
    onSuccess: () => {
      invalidate()
      toast.success('Item restored to your library')
    },
    onError: (err: Error) => toast.error(err.message || 'Could not restore the item'),
  })

  const purgeMutation = useMutation({
    mutationFn: (id: string) =>
      api(`/api/knowledge/${encodeURIComponent(id)}/purge`, { method: 'POST', body: '{}' }),
    onSuccess: () => {
      invalidate()
      toast.success('Item permanently deleted')
    },
    onError: (err: Error) => toast.error(err.message || 'Could not delete the item'),
  })

  return (
    <div className="space-y-6">
      <PageHeader
        className="mb-0"
        eyebrow="Workspace"
        title="Trash"
        description="Deleted items are kept here until permanently removed — restore them anytime, or purge them for good."
      />

      {isError ? (
        <ErrorNote
          message={error instanceof Error ? error.message : 'Could not load trash'}
          onRetry={() => void refetch()}
        />
      ) : isLoading ? (
        <LoadingRows rows={3} />
      ) : !data || data.items.length === 0 ? (
        <EmptyState icon={Trash2} title="Trash is empty" description="Items you delete will appear here." />
      ) : (
        <Stagger className="noema-panel divide-y divide-border/70 overflow-hidden" gap={0.05}>
          {data.items.map((item) => {
            const deleted = new Date(item.deletedAt)
            const deletedLabel = Number.isNaN(deleted.getTime())
              ? ''
              : formatDistanceToNow(deleted, { addSuffix: true })
            return (
              <StaggerItem
                key={item.id}
                className={cn(
                  ROW_HOVER,
                  'flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:px-5'
                )}
              >
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-accent"
                  aria-hidden="true"
                >
                  <ContentTypeIcon type={item.contentType} className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-muted-foreground">{item.title}</p>
                  <p className="noema-count mt-0.5 text-xs text-muted-foreground">
                    {TYPE_LABELS[item.contentType] ?? item.contentType} · deleted {deletedLabel}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="noema-press h-9 rounded-lg"
                    onClick={() => restoreMutation.mutate(item.id)}
                    disabled={restoreMutation.isPending || purgeMutation.isPending}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Restore
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="noema-press h-9 rounded-lg text-warning hover:bg-warning/10 hover:text-warning"
                    onClick={() => setPurgeTarget(item)}
                    disabled={restoreMutation.isPending || purgeMutation.isPending}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Delete permanently
                  </Button>
                </div>
              </StaggerItem>
            )
          })}
        </Stagger>
      )}

      {/* Purge confirmation */}
      <AlertDialog open={purgeTarget !== null} onOpenChange={(v) => !v && setPurgeTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{purgeTarget?.title}” permanently?</AlertDialogTitle>
            <AlertDialogDescription>
              This cannot be undone. The item and its stored file will be removed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (purgeTarget) purgeMutation.mutate(purgeTarget.id)
                setPurgeTarget(null)
              }}
            >
              Delete permanently
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
