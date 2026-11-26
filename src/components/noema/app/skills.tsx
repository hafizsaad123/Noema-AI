// Skills — create and manage reusable instruction presets that tune how
// Noema AI answers. Skills are picked in the Ask composer with "/" and can
// be enabled, edited, recolored or removed here. The icon and color maps are
// shared with the Ask view so both surfaces render identical tiles.
//
// v4 "Ink & Gold": the capability catalog. Gold-topline stat strip, a
// "most used" featured band and HoverGlow catalog cards.
'use client'

import { useState } from 'react'
import type { ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { motion, useReducedMotion } from 'framer-motion'
import { toast } from 'sonner'
import {
  ArrowRight,
  Bot,
  CircleCheck,
  FileText,
  Globe,
  Loader2,
  MoreHorizontal,
  NotebookPen,
  Pencil,
  PenLine,
  Plus,
  Scale,
  Search,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { useRouter } from '@/app/router'
import { api, jsonBody, ApiError } from '@/lib/noema/client'
import {
  AnimatedNumber,
  HoverGlow,
  Reveal,
  SPRING_POP,
  Stagger,
  StaggerItem,
} from '@/components/noema/shared/motion'
import { PageHeader, StatTile } from '@/components/noema/shared/page'
import {
  EmptyState,
  ErrorNote,
  LoadingRows,
} from '@/components/noema/shared/states'
import type { SkillData } from '@/components/noema/shared/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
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
import { cn } from '@/lib/utils'

/** Icon vocabulary for skills — shared with the Ask composer palette. */
export const SKILL_ICONS: Record<string, LucideIcon> = {
  sparkles: Sparkles,
  search: Search,
  'notebook-pen': NotebookPen,
  'pen-line': PenLine,
  bot: Bot,
  globe: Globe,
  'file-text': FileText,
  scale: Scale,
}

/** Soft tile styles per skill color — shared with the Ask composer palette. */
export const SKILL_COLORS: Record<string, string> = {
  blue: 'bg-primary/10 text-brand-text border-primary/25',
  green:
    'bg-[#0E7A4B]/10 text-[#0E7A4B] border-[#0E7A4B]/25',
  amber:
    'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25',
  violet:
    'bg-orange-500/10 text-orange-700 dark:text-orange-400 border-orange-500/25',
  rose: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25',
  cyan: 'bg-stone-500/10 text-stone-600 dark:text-stone-400 border-stone-500/25',
}

/** Solid dot colors for the picker (the tile map is too soft for swatches). */
const COLOR_DOTS: Record<string, string> = {
  blue: 'bg-primary',
  green: 'bg-[#0E7A4B]',
  amber: 'bg-amber-500',
  violet: 'bg-orange-500',
  rose: 'bg-rose-500',
  cyan: 'bg-stone-500',
}

const ICON_LABELS: Record<string, string> = {
  sparkles: 'Sparkles',
  search: 'Search',
  'notebook-pen': 'Notebook',
  'pen-line': 'Pen',
  bot: 'Bot',
  globe: 'Globe',
  'file-text': 'Document',
  scale: 'Scale',
}

const COLOR_LABELS: Record<string, string> = {
  blue: 'Blue',
  green: 'Green',
  amber: 'Amber',
  violet: 'Violet',
  rose: 'Rose',
  cyan: 'Cyan',
}

export function skillIcon(icon: string): LucideIcon {
  return SKILL_ICONS[icon] ?? Sparkles
}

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

export function SkillsView() {
  const router = useRouter()
  const queryClient = useQueryClient()

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<SkillData | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<SkillData | null>(null)

  const skillsQuery = useQuery({
    queryKey: ['noema-skills'],
    queryFn: () => api<{ skills: SkillData[] }>('/api/skills'),
  })

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['noema-skills'] })
  }

  const toggleMutation = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      api<SkillData>(`/api/skills/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
      }),
    onSuccess: invalidate,
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : 'Could not update the skill.',
      )
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api(`/api/skills/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Skill deleted')
      setDeleteTarget(null)
      invalidate()
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : 'Could not delete the skill.',
      )
    },
  })

  const openCreate = () => {
    setEditing(null)
    setDialogOpen(true)
  }

  const openEdit = (skill: SkillData) => {
    setEditing(skill)
    setDialogOpen(true)
  }

  const skills = skillsQuery.data?.skills ?? []
  const enabledCount = skills.filter((s) => s.enabled).length
  const totalUsage = skills.reduce((sum, s) => sum + s.usageCount, 0)
  const featured = skills
    .filter((s) => s.usageCount > 0)
    .sort((a, b) => b.usageCount - a.usageCount)
    .slice(0, 3)

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        className="mb-0"
        eyebrow="Intelligence"
        title="Skills"
        description={
          <>
            Reusable instructions that tune how Noema AI answers. Pick one in
            the composer with <kbd className="noema-kbd">/</kbd> or manage
            them here.
          </>
        }
        actions={
          <Button onClick={openCreate} className="shrink-0">
            <Plus className="h-4 w-4" aria-hidden="true" /> New skill
          </Button>
        }
      />

      {skillsQuery.isLoading ? (
        <LoadingRows rows={4} />
      ) : skillsQuery.isError ? (
        <ErrorNote
          message="Could not load skills."
          onRetry={() => void skillsQuery.refetch()}
        />
      ) : skills.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title="No skills yet"
          description="Create your first skill to tune how Noema AI answers."
          action={{ label: 'New skill', onClick: openCreate }}
        />
      ) : (
        <>
          {/* Stats strip */}
          <Stagger className="grid grid-cols-1 gap-3 sm:grid-cols-3" gap={0.07}>
            <StaggerItem className="h-full">
              <StatTile
                className="h-full"
                label="Total skills"
                icon={<Sparkles className="h-4 w-4" aria-hidden="true" />}
                value={<AnimatedNumber value={skills.length} />}
              />
            </StaggerItem>
            <StaggerItem className="h-full">
              <StatTile
                className="h-full"
                label="Enabled"
                icon={<CircleCheck className="h-4 w-4" aria-hidden="true" />}
                value={<AnimatedNumber value={enabledCount} />}
              />
            </StaggerItem>
            <StaggerItem className="h-full">
              <StatTile
                className="h-full"
                label="Times used"
                icon={<TrendingUp className="h-4 w-4" aria-hidden="true" />}
                value={<AnimatedNumber value={totalUsage} />}
              />
            </StaggerItem>
          </Stagger>

          {/* Featured — the skills you reach for most */}
          {featured.length > 0 && (
            <Reveal>
              <section className="noema-panel noema-topline p-5 sm:p-6" aria-label="Most used skills">
                <p className="noema-label mb-4">Most used</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {featured.map((skill) => {
                    const Icon = skillIcon(skill.icon)
                    return (
                      <button
                        key={skill.id}
                        type="button"
                        onClick={() => router.go('/app/ask')}
                        className="noema-card noema-press noema-sheen group flex items-center gap-3 p-3.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                        aria-label={`Use ${skill.name} in Noema AI`}
                      >
                        <span
                          className={cn(
                            'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border',
                            SKILL_COLORS[skill.color] ?? SKILL_COLORS.blue,
                          )}
                          aria-hidden="true"
                        >
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-foreground">
                            {skill.name}
                          </span>
                          <span className="noema-count block text-xs text-muted-foreground">
                            Used {skill.usageCount}×
                          </span>
                        </span>
                        <ArrowRight
                          className="h-4 w-4 shrink-0 text-muted-foreground transition-colors duration-200 group-hover:text-brand-text"
                          aria-hidden="true"
                        />
                      </button>
                    )
                  })}
                </div>
              </section>
            </Reveal>
          )}

          {/* Skill cards */}
          <Stagger className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" gap={0.06}>
            {skills.map((skill) => {
              const Icon = skillIcon(skill.icon)
              const toggling =
                toggleMutation.isPending &&
                toggleMutation.variables?.id === skill.id
              return (
                <StaggerItem key={skill.id} className="h-full">
                  <HoverGlow as="article" className="noema-sheen flex h-full flex-col p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span
                          className={cn(
                            'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border',
                            SKILL_COLORS[skill.color] ?? SKILL_COLORS.blue,
                          )}
                          aria-hidden="true"
                        >
                          <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold leading-snug text-foreground">
                            {skill.name}
                          </p>
                          <span
                            className="noema-chip mt-1.5"
                            data-tone={skill.isBuiltin ? 'brand' : undefined}
                          >
                            {skill.isBuiltin ? 'Built-in' : 'Custom'}
                          </span>
                        </div>
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 shrink-0 text-muted-foreground"
                            aria-label={`Options for ${skill.name}`}
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44">
                          <DropdownMenuItem onClick={() => openEdit(skill)}>
                            <Pencil className="h-4 w-4" /> Edit
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => router.go('/app/ask')}>
                            <Sparkles className="h-4 w-4" /> Try in Noema AI
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-destructive focus:text-destructive"
                            onClick={() => setDeleteTarget(skill)}
                          >
                            <Trash2 className="h-4 w-4" /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>

                    <p className="mt-3 line-clamp-2 min-h-11 flex-1 text-sm leading-relaxed text-muted-foreground">
                      {skill.description || 'No description yet.'}
                    </p>

                    <div className="mt-4 flex items-center justify-between gap-3 border-t border-border pt-3.5">
                      <span className="text-xs text-muted-foreground">
                        {skill.usageCount > 0 ? (
                          <>
                            Used{' '}
                            <span className="noema-count font-medium text-foreground/75">
                              {skill.usageCount}
                            </span>
                            ×
                          </>
                        ) : (
                          'Not used yet'
                        )}
                      </span>
                      <div className="flex items-center gap-2">
                        <Label
                          htmlFor={`skill-enabled-${skill.id}`}
                          className="text-xs text-muted-foreground"
                        >
                          {skill.enabled ? 'On' : 'Off'}
                        </Label>
                        <PopSwitch on={skill.enabled}>
                          <Switch
                            id={`skill-enabled-${skill.id}`}
                            checked={skill.enabled}
                            disabled={toggling}
                            onCheckedChange={(enabled) =>
                              toggleMutation.mutate({ id: skill.id, enabled })
                            }
                          />
                        </PopSwitch>
                      </div>
                    </div>
                  </HoverGlow>
                </StaggerItem>
              )
            })}
          </Stagger>
        </>
      )}

      {/* Create / edit dialog */}
      <SkillDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        skill={editing}
      />

      {/* Delete confirmation */}
      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{deleteTarget?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              The skill will be removed from your workspace and will no longer
              appear in the composer. You can recreate it at any time.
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
              Delete skill
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

interface SkillFormErrors {
  name?: string
  description?: string
  instructions?: string
}

/** Shared create/edit dialog. `skill === null` means create mode. */
function SkillDialog({
  open,
  onOpenChange,
  skill,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  skill: SkillData | null
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {/* Mounting a fresh form on open keeps its state naturally reset. */}
        {open && <SkillForm skill={skill} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

function SkillForm({
  skill,
  onDone,
}: {
  skill: SkillData | null
  onDone: () => void
}) {
  const queryClient = useQueryClient()

  const [name, setName] = useState(skill?.name ?? '')
  const [description, setDescription] = useState(skill?.description ?? '')
  const [instructions, setInstructions] = useState(skill?.instructions ?? '')
  const [icon, setIcon] = useState(
    skill && skill.icon in SKILL_ICONS ? skill.icon : 'sparkles',
  )
  const [color, setColor] = useState(
    skill && skill.color in SKILL_COLORS ? skill.color : 'blue',
  )
  const [errors, setErrors] = useState<SkillFormErrors>({})

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        name: name.trim(),
        description: description.trim(),
        instructions: instructions.trim(),
        icon,
        color,
      }
      return skill
        ? api<SkillData>(`/api/skills/${skill.id}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          })
        : api<SkillData>('/api/skills', jsonBody(payload))
    },
    onSuccess: () => {
      toast.success(skill ? 'Skill updated' : 'Skill created')
      void queryClient.invalidateQueries({ queryKey: ['noema-skills'] })
      onDone()
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : 'Could not save the skill.',
      )
    },
  })

  const validate = (): boolean => {
    const next: SkillFormErrors = {}
    if (!name.trim()) next.name = 'Name is required.'
    else if (name.trim().length > 60)
      next.name = 'Name must be at most 60 characters.'
    if (!description.trim()) next.description = 'Description is required.'
    else if (description.trim().length > 200)
      next.description = 'Description must be at most 200 characters.'
    if (!instructions.trim()) next.instructions = 'Instructions are required.'
    else if (instructions.trim().length > 4000)
      next.instructions = 'Instructions must be at most 4000 characters.'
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
        <DialogTitle>{skill ? 'Edit skill' : 'New skill'}</DialogTitle>
        <DialogDescription>
          Skills are reusable instructions that tune how Noema AI answers when
          active.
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
          <Label htmlFor="skill-name">Name</Label>
          <Input
            id="skill-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Deep researcher"
            autoFocus
            aria-invalid={!!errors.name}
            required
            className="noema-field"
          />
          {errors.name && (
            <p className="text-xs text-destructive">{errors.name}</p>
          )}
        </div>

        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <Label htmlFor="skill-description">Description</Label>
            <span
              className={cn(
                'noema-count text-[11px]',
                description.length > 200
                  ? 'text-destructive'
                  : 'text-muted-foreground',
              )}
            >
              {description.length}/200
            </span>
          </div>
          <Input
            id="skill-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="A one-line summary shown in the composer"
            aria-invalid={!!errors.description}
            required
            className="noema-field"
          />
          {errors.description && (
            <p className="text-xs text-destructive">{errors.description}</p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="skill-instructions">Instructions</Label>
          <Textarea
            id="skill-instructions"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            rows={6}
            placeholder="e.g. Always cite sources. Prefer primary references. Flag disagreements between sources."
            className="noema-field resize-y text-sm leading-6"
            aria-invalid={!!errors.instructions}
            required
          />
          <p className="text-xs text-muted-foreground">
            How should Noema AI behave when this skill is active?
          </p>
          {errors.instructions && (
            <p className="text-xs text-destructive">{errors.instructions}</p>
          )}
        </div>

        <div className="space-y-2">
          <Label>Icon</Label>
          <div className="flex flex-wrap gap-2">
            {Object.entries(SKILL_ICONS).map(([key, Icon]) => (
              <button
                key={key}
                type="button"
                aria-label={ICON_LABELS[key] ?? key}
                aria-pressed={icon === key}
                onClick={() => setIcon(key)}
                className={cn(
                  'noema-press flex h-9 w-9 items-center justify-center rounded-lg border transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                  icon === key
                    ? 'border-primary bg-primary/10 text-brand-text noema-shadow-soft'
                    : 'border-border bg-muted/40 text-muted-foreground hover:-translate-y-0.5 hover:border-primary/40',
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <Label>Color</Label>
          <div className="flex flex-wrap gap-2.5">
            {Object.entries(COLOR_DOTS).map(([key, dot]) => (
              <button
                key={key}
                type="button"
                aria-label={COLOR_LABELS[key] ?? key}
                aria-pressed={color === key}
                onClick={() => setColor(key)}
                className={cn(
                  'noema-press h-6 w-6 rounded-full transition-all hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                  dot,
                  color === key &&
                    'ring-2 ring-ring ring-offset-2 ring-offset-background',
                )}
              />
            ))}
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onDone}>
            Cancel
          </Button>
          <Button
            type="submit"
            className="noema-ripple"
            disabled={saveMutation.isPending}
          >
            {saveMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            )}
            {skill ? 'Save changes' : 'Create skill'}
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}
