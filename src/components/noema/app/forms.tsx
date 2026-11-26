// Forms — the module home. A Google Forms-style list: every form with its
// status, response count and last edit, plus share / duplicate / delete row
// actions and the deep-linked create flow (?new=1 from the command palette).
'use client'

import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { formatDistanceToNow } from 'date-fns'
import { toast } from 'sonner'
import {
  ClipboardList,
  Copy,
  ExternalLink,
  MoreHorizontal,
  Pencil,
  Plus,
  Share2,
  Trash2,
} from 'lucide-react'

import { useRouter } from '@/app/router'
import { api, jsonBody, ApiError } from '@/lib/noema/client'
import type { FormDetailData, FormSummaryData } from '@/lib/noema/forms'
import { ErrorNote, LoadingRows } from '@/components/noema/shared/states'
import { Stagger, StaggerItem } from '@/components/noema/shared/motion'
import { PageHeader } from '@/components/noema/shared/page'
import { NoemaMascot } from '@/components/noema/shared/logo'
import { Button } from '@/components/ui/button'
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

type ChipTone = 'success' | 'warning' | undefined

const STATUS_TONES: Record<string, ChipTone> = {
  draft: undefined,
  open: 'success',
  closed: 'warning',
}

function statusLabel(status: string): string {
  if (status === 'open') return 'Open'
  if (status === 'closed') return 'Closed'
  return 'Draft'
}

function timeAgo(iso: string): string {
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true })
  } catch {
    return ''
  }
}

/** Full shareable link for a form's public submit page. */
function shareUrl(slug: string): string {
  return `${window.location.origin}${window.location.pathname}#/f/${slug}`
}

async function copyShareLink(slug: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(shareUrl(slug))
    toast.success('Link copied')
  } catch {
    toast.error('Could not copy the link')
  }
}

export function FormsView() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [deleteTarget, setDeleteTarget] = useState<FormSummaryData | null>(null)

  const formsQuery = useQuery({
    queryKey: ['noema-forms'],
    queryFn: () => api<{ forms: FormSummaryData[] }>('/api/forms'),
  })

  const createMutation = useMutation({
    mutationFn: () =>
      api<{ id: string; slug: string }>('/api/forms', jsonBody({})),
    onSuccess: (res) => {
      toast.success('Form created')
      void queryClient.invalidateQueries({ queryKey: ['noema-forms'] })
      router.go(`/app/forms/${res.id}`)
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not create the form.')
    },
  })

  // Deep link: /app/forms?new=1 (sidebar / command palette) creates a form
  // immediately, then routes into the builder. The param is replaced away so
  // reload and back-button history stay clean.
  const wantsNew = router.query.get('new') === '1'
  useEffect(() => {
    if (!wantsNew) return
    router.go('/app/forms', { replace: true })
    if (!createMutation.isPending) createMutation.mutate()
  }, [wantsNew])

  // Duplicate: fetch the source detail (questions live on the detail only),
  // create a copy, then push the questions + status over.
  const duplicateMutation = useMutation({
    mutationFn: async (source: FormSummaryData) => {
      const { form } = await api<{ form: FormDetailData }>(`/api/forms/${source.id}`)
      const created = await api<{ id: string; slug: string }>('/api/forms', jsonBody({
        title: `${source.title} (copy)`.slice(0, 120),
        description: source.description,
      }))
      await api(`/api/forms/${created.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ questions: form.questions, status: form.status }),
      })
      return created.id
    },
    onSuccess: (id) => {
      toast.success('Form duplicated')
      void queryClient.invalidateQueries({ queryKey: ['noema-forms'] })
      router.go(`/app/forms/${id}`)
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not duplicate the form.')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api(`/api/forms/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Form deleted')
      setDeleteTarget(null)
      void queryClient.invalidateQueries({ queryKey: ['noema-forms'] })
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not delete the form.')
    },
  })

  const forms = formsQuery.data?.forms ?? []

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Forms"
        title="Ask anyone anything"
        description="Build surveys and quizzes, share a link, watch responses land in your workspace."
        actions={
          <button
            type="button"
            className="btn-3d noema-press noema-ripple h-10 px-4 text-sm"
            disabled={createMutation.isPending}
            onClick={() => createMutation.mutate()}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Form
          </button>
        }
      />

      {formsQuery.isLoading ? (
        <LoadingRows rows={4} />
      ) : formsQuery.isError ? (
        <ErrorNote message="Could not load forms." onRetry={() => void formsQuery.refetch()} />
      ) : forms.length === 0 ? (
        <EmptyForms onCreate={() => createMutation.mutate()} />
      ) : (
        <div className="noema-panel p-2">
          <Stagger className="flex flex-col gap-1" gap={0.05} y={10}>
            {forms.map((form) => (
              <StaggerItem key={form.id} className="noema-row group">
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent transition-colors duration-200 group-hover:bg-brand-soft/70"
                  aria-hidden="true"
                >
                  <ClipboardList className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                </span>
                <button
                  type="button"
                  onClick={() => router.go(`/app/forms/${form.id}`)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text"
                  aria-label={`Open ${form.title}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium transition-colors duration-150 group-hover:text-brand-text">
                      {form.title}
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                      <span className="noema-chip" data-tone={STATUS_TONES[form.status] ?? undefined}>
                        {statusLabel(form.status)}
                      </span>
                      <span className="noema-count">
                        {form.responseCount} {form.responseCount === 1 ? 'response' : 'responses'}
                      </span>
                    </span>
                  </span>
                  <span className="noema-count shrink-0 text-xs text-muted-foreground">
                    {timeAgo(form.updatedAt)}
                  </span>
                </button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="noema-press h-8 w-8 shrink-0 text-muted-foreground opacity-100 transition-opacity duration-150 focus-visible:opacity-100 data-[state=open]:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                  aria-label={`Share ${form.title}`}
                  onClick={() => void copyShareLink(form.slug)}
                >
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="noema-press h-8 w-8 shrink-0 text-muted-foreground opacity-100 transition-opacity duration-150 focus-visible:opacity-100 data-[state=open]:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                      aria-label={`Options for ${form.title}`}
                    >
                      <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-44">
                    <DropdownMenuItem onClick={() => router.go(`/app/forms/${form.id}`)}>
                      <Pencil className="h-4 w-4" aria-hidden="true" /> Open builder
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => void copyShareLink(form.slug)}>
                      <Copy className="h-4 w-4" aria-hidden="true" /> Copy link
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => window.open(shareUrl(form.slug), '_blank', 'noopener')}
                    >
                      <ExternalLink className="h-4 w-4" aria-hidden="true" /> View public form
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={duplicateMutation.isPending}
                      onClick={() => duplicateMutation.mutate(form)}
                    >
                      <Copy className="h-4 w-4" aria-hidden="true" /> Duplicate
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      onClick={() => setDeleteTarget(form)}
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

      {/* Delete confirmation (soft delete — the form leaves the list) */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this form?</AlertDialogTitle>
            <AlertDialogDescription>
              “{deleteTarget?.title}” and its {deleteTarget?.responseCount ?? 0} responses will be
              removed from your workspace. Existing links will stop accepting responses.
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

function EmptyForms({ onCreate }: { onCreate: () => void }) {
  return (
    <div className="flex flex-col items-center gap-5 rounded-2xl border border-dashed border-border bg-muted/40 px-6 py-16 text-center">
      <NoemaMascot size={72} className="noema-float" aria-hidden="true" />
      <div className="space-y-1">
        <p className="text-sm font-semibold text-foreground">
          Ask, gather, understand — create your first form
        </p>
        <p className="mx-auto max-w-sm text-sm leading-relaxed text-muted-foreground">
          Build a survey or quiz in minutes, share one link, and watch responses land in your
          workspace.
        </p>
      </div>
      <button
        type="button"
        className="btn-3d noema-press noema-ripple h-10 px-4 text-sm"
        onClick={onCreate}
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        New Form
      </button>
    </div>
  )
}
