// NOEMA v5 page scaffolding — one consistent, premium page anatomy for every
// workspace view: an eyebrow label, a confident display title, a supporting
// line, and an actions row. Views compose <PageHeader> + their own content.
'use client'

import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { FadeIn } from '@/components/noema/shared/motion'

/**
 * Standard workspace page header.
 *
 *   <PageHeader
 *     eyebrow="Knowledge"
 *     title="Library"
 *     description="Everything you've captured, understood and connected."
 *     actions={<Button>Add knowledge</Button>}
 *   />
 */
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
  compact = false,
}: {
  eyebrow?: string
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  className?: string
  compact?: boolean
}) {
  return (
    <FadeIn
      className={cn(
        'flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between',
        compact ? 'mb-4' : 'mb-6',
        className
      )}
    >
      <div className="min-w-0 max-w-2xl">
        {eyebrow && (
          <p className="noema-label mb-1.5 flex items-center gap-2">
            <span
              aria-hidden="true"
              className="inline-block h-[3px] w-[3px] rounded-full bg-[var(--brand-deep)] shadow-[0_0_6px_color-mix(in_srgb,var(--brand)_60%,transparent)]"
            />
            {eyebrow}
          </p>
        )}
        <h1
          className={cn(
            'noema-display-sm text-foreground',
            compact ? 'text-xl' : 'text-[1.65rem] sm:text-[1.85rem]'
          )}
        >
          {title}
        </h1>
        {description && (
          <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex shrink-0 flex-wrap items-center gap-2.5">{actions}</div>
      )}
    </FadeIn>
  )
}

/**
 * Filter/toolbar row that sits directly under the header — segmented
 * controls, search fields, view switches.
 */
export function PageToolbar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <FadeIn
      delay={0.05}
      className={cn(
        'mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between',
        className
      )}
    >
      {children}
    </FadeIn>
  )
}

/**
 * A stat tile — label, animated value, optional trend hint. Used in dashboards
 * and overview strips. v5: icon sits in a gold-soft tile, the card wears a
 * one-shot sheen on hover, and the value bumps when it changes.
 */
export function StatTile({
  label,
  value,
  hint,
  icon,
  onClick,
  className,
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  icon?: ReactNode
  onClick?: () => void
  className?: string
}) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      onClick={onClick}
      className={cn(
        'noema-card noema-lift noema-sheen group flex flex-col items-start gap-1 p-4 text-left',
        onClick && 'cursor-pointer',
        className
      )}
    >
      <div className="flex w-full items-center justify-between gap-2">
        <p className="noema-label transition-colors duration-300 group-hover:text-foreground/70">
          {label}
        </p>
        {icon && (
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[color-mix(in_srgb,var(--brand)_14%,transparent)] text-[color-mix(in_srgb,var(--brand-deep)_82%,var(--foreground))] transition-transform duration-300 group-hover:scale-110">
            {icon}
          </span>
        )}
      </div>
      <p className="noema-count text-2xl font-semibold tracking-[-0.03em] text-foreground">
        {value}
      </p>
      {hint && <p className="text-xs leading-snug text-muted-foreground">{hint}</p>}
    </Tag>
  )
}
