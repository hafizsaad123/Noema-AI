// Projects — scoping container for knowledge, decisions, documents and
// conversations. Grid of project cards with a create dialog.
//
// v4 "Ink & Gold": porcelain canvas, quiet white cards with a soft accent in
// the project's own color (top band + tinted icon tile + dot), hairline
// structure and staggered entrances.
'use client'

import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { formatDistanceToNow } from 'date-fns'
import { toast } from 'sonner'
import { BrainCircuit, CheckSquare, FileText, FolderKanban, Plus, Scale } from 'lucide-react'

import { useRouter } from '@/app/router'
import { api, jsonBody, ApiError } from '@/lib/noema/client'
import { Stagger, StaggerItem } from '@/components/noema/shared/motion'
import { PageHeader } from '@/components/noema/shared/page'
import { StatusBadge } from '@/components/noema/shared/status'
import { EmptyState, ErrorNote, LoadingRows } from '@/components/noema/shared/states'
import type { ProjectSummary } from '@/components/noema/shared/types'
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
import { cn } from '@/lib/utils'

const PROJECT_COLORS = ['#E8B400', '#251D00', '#0E7A4B', '#B8860B', '#DC2626', '#C2410C', '#7C7362']

function timeAgo(iso: string): string {
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true })
  } catch {
    return ''
  }
}

export function ProjectsView() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [createOpen, setCreateOpen] = useState(false)

  const projectsQuery = useQuery({
    queryKey: ['noema-projects'],
    queryFn: () => api<{ projects: ProjectSummary[] }>('/api/projects'),
  })

  // v6 — lightweight task fetch for the per-project task count chips.
  // One request per view load; counting happens client-side.
  const tasksQuery = useQuery({
    queryKey: ['tasks'],
    queryFn: () => api<{ tasks: { projectId: string | null }[] }>('/api/tasks'),
  })

  const tasksByProject = useMemo(() => {
    const map = new Map<string, number>()
    for (const task of tasksQuery.data?.tasks ?? []) {
      if (task.projectId) map.set(task.projectId, (map.get(task.projectId) ?? 0) + 1)
    }
    return map
  }, [tasksQuery.data])

  const createMutation = useMutation({
    mutationFn: (payload: { name: string; description?: string; color: string }) =>
      api<{ id: string }>('/api/projects', jsonBody(payload)),
    onSuccess: (res) => {
      toast.success('Project created')
      setCreateOpen(false)
      void queryClient.invalidateQueries({ queryKey: ['noema-projects'] })
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
      void queryClient.invalidateQueries({ queryKey: ['overview'] })
      router.go(`/app/projects/${res.id}`)
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not create the project.')
    },
  })

  const projects = projectsQuery.data?.projects ?? []

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        className="mb-0"
        eyebrow="Knowledge"
        title="Projects"
        description="Projects scope your knowledge, decisions and conversations around one effort."
        actions={
          <Button className="noema-press noema-ripple" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" /> New project
          </Button>
        }
      />

      {projectsQuery.isLoading ? (
        <LoadingRows rows={3} />
      ) : projectsQuery.isError ? (
        <ErrorNote message="Could not load projects." onRetry={() => void projectsQuery.refetch()} />
      ) : projects.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="No projects yet"
          description="Projects scope your knowledge, decisions and conversations."
          action={{ label: 'New project', onClick: () => setCreateOpen(true) }}
        />
      ) : (
        <Stagger className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" gap={0.05}>
          {projects.map((p) => (
            <StaggerItem key={p.id} className="h-full">
              <button
                type="button"
                onClick={() => router.go(`/app/projects/${p.id}`)}
                className="noema-card noema-sheen noema-press group flex h-full w-full flex-col gap-3 p-5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {/* Soft accent band in the project's own color — strongest at the
                    left edge, melting into the card */}
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 h-[3px]"
                  style={{
                    background: `linear-gradient(90deg, ${p.color} 0%, ${p.color}26 100%)`,
                    opacity: 0.9,
                  }}
                />
                <span className="flex items-center gap-2.5">
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-transform duration-300 group-hover:scale-105"
                    style={{ backgroundColor: `${p.color}1a`, color: p.color }}
                    aria-hidden="true"
                  >
                    <FolderKanban className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <h2 className="truncate text-sm font-semibold tracking-[-0.01em] text-foreground">
                    {p.name}
                  </h2>
                </span>
                {p.description && (
                  <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">
                    {p.description}
                  </p>
                )}
                <span className="mt-auto flex flex-wrap items-center gap-1.5">
                  <span className="noema-chip">
                    <BrainCircuit className="h-3 w-3" aria-hidden="true" />
                    <span className="noema-count font-medium">
                      {p.counts?.knowledge ?? 0}
                    </span>
                    <span className="sr-only">knowledge items</span>
                  </span>
                  <span className="noema-chip">
                    <FileText className="h-3 w-3" aria-hidden="true" />
                    <span className="noema-count font-medium">
                      {p.counts?.documents ?? 0}
                    </span>
                    <span className="sr-only">documents</span>
                  </span>
                  <span className="noema-chip">
                    <CheckSquare className="h-3 w-3" aria-hidden="true" />
                    <span className="noema-count font-medium">
                      {tasksQuery.isFetching && !tasksQuery.data ? '…' : (tasksByProject.get(p.id) ?? 0)}
                    </span>
                    <span className="sr-only">tasks</span>
                  </span>
                  <span className="noema-chip">
                    <Scale className="h-3 w-3" aria-hidden="true" />
                    <span className="noema-count font-medium">
                      {p.counts?.decisions ?? 0}
                    </span>
                    <span className="sr-only">decisions</span>
                  </span>
                </span>
                <span className="flex items-center justify-between gap-2 border-t border-border/70 pt-2.5">
                  <span className="inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                    <span
                      className="noema-dot shrink-0"
                      style={{ backgroundColor: p.color }}
                      aria-hidden="true"
                    />
                    <span className="noema-count truncate">Updated {timeAgo(p.updatedAt)}</span>
                  </span>
                  <StatusBadge status={p.status} />
                </span>
              </button>
            </StaggerItem>
          ))}
          <StaggerItem className="h-full">
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="group flex h-full min-h-[11rem] w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-input bg-card/40 p-5 text-muted-foreground noema-press transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-deep/40 hover:bg-card hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <span
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-soft/70 text-brand-text transition-transform duration-300 group-hover:scale-110"
                aria-hidden="true"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="text-sm font-medium">New project</span>
              <span className="text-xs text-muted-foreground">Group work around one effort</span>
            </button>
          </StaggerItem>
        </Stagger>
      )}

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          {createOpen && (
            <ProjectFormDialog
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

function ProjectFormDialog({
  onSubmit,
  onCancel,
  submitting,
}: {
  onSubmit: (payload: { name: string; description?: string; color: string }) => void
  onCancel: () => void
  submitting: boolean
}) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [color, setColor] = useState(PROJECT_COLORS[0])

  return (
    <>
      <DialogHeader>
        <DialogTitle>New project</DialogTitle>
        <DialogDescription>
          Group knowledge, decisions and conversations around one effort.
        </DialogDescription>
      </DialogHeader>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim() || submitting) return
          onSubmit({
            name: name.trim(),
            ...(description.trim() ? { description: description.trim() } : {}),
            color,
          })
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="project-name">Name</Label>
          <Input
            id="project-name"
            className="noema-field"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Project Atlas"
            autoFocus
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="project-description">Description</Label>
          <Textarea
            id="project-description"
            className="noema-field"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What is this project about? (optional)"
            rows={3}
          />
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Color</legend>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Project color">
            {PROJECT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={color === c}
                aria-label={`Color ${c}`}
                onClick={() => setColor(c)}
                className={cn(
                  'noema-press flex h-8 w-8 items-center justify-center rounded-full border-2 transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                  color === c
                    ? 'scale-110 border-foreground'
                    : 'border-transparent hover:scale-105'
                )}
              >
                <span className="h-5 w-5 rounded-full" style={{ backgroundColor: c }} />
              </button>
            ))}
          </div>
        </fieldset>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" className="noema-press noema-ripple" disabled={!name.trim() || submitting}>
            Create project
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}
