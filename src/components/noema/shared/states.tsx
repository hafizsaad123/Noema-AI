// Empty, loading, and error state patterns for NOEMA views — v5.
// Quiet, purposeful states with a soft gold gesture on the icon and
// warm shimmer skeletons (a light band sweeps across while loading).
'use client'

import { LucideIcon, Inbox, AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { FadeIn } from '@/components/noema/shared/motion'

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon
  title: string
  description?: string
  action?: { label: string; onClick: () => void }
  className?: string
}) {
  return (
    <FadeIn
      className={cn(
        'group flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-muted/40 px-6 py-16 text-center',
        className
      )}
    >
      <div className="relative flex h-12 w-12 items-center justify-center">
        <div
          aria-hidden="true"
          className="absolute inset-0 rounded-2xl bg-[radial-gradient(closest-side,var(--brand),transparent)] opacity-15 transition-opacity duration-500 group-hover:opacity-30"
        />
        {/* A thin gold ring breathes around the icon tile at rest */}
        <div
          aria-hidden="true"
          className="absolute -inset-1.5 rounded-2xl border border-[color-mix(in_srgb,var(--brand)_22%,transparent)] noema-breathe"
        />
        <div className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-card shadow-[var(--shadow-soft)] transition-transform duration-300 group-hover:-translate-y-0.5">
          <Icon
            className="h-5 w-5 text-muted-foreground transition-colors duration-300 group-hover:text-brand-text"
            aria-hidden="true"
          />
        </div>
      </div>
      <div className="space-y-1">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        {description && (
          <p className="mx-auto max-w-sm text-sm leading-relaxed text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {action && (
        <Button size="sm" onClick={action.onClick} className="mt-1">
          {action.label}
        </Button>
      )}
    </FadeIn>
  )
}

/* Shimmer skeletons — a warm band of light sweeps across each block. */

export function SkeletonBlock({ className }: { className?: string }) {
  return <div className={cn('noema-skeleton rounded-lg', className)} aria-hidden="true" />
}

/** One text line; pass width via className (e.g. w-2/5). */
export function SkeletonText({ className }: { className?: string }) {
  return <SkeletonBlock className={cn('h-3.5', className)} />
}

/** A media-style block (thumbnail, avatar, chart tile). */
export function SkeletonMedia({ className }: { className?: string }) {
  return <SkeletonBlock className={cn('h-16 w-16 shrink-0 rounded-xl', className)} />
}

/** Card-shaped skeleton: header row + a few body lines. */
export function SkeletonCard({ className, lines = 3 }: { className?: string; lines?: number }) {
  return (
    <div
      className={cn('noema-panel space-y-3 p-4', className)}
      aria-busy="true"
      aria-label="Loading"
    >
      <div className="flex items-center gap-3">
        <SkeletonMedia className="h-9 w-9 rounded-lg" />
        <div className="flex-1 space-y-2">
          <SkeletonBlock className="h-3 w-2/5" />
          <SkeletonBlock className="h-2.5 w-1/4" />
        </div>
      </div>
      <div className="space-y-2">
        {Array.from({ length: lines }).map((_, i) => (
          <SkeletonBlock key={i} className="h-2.5" />
        ))}
      </div>
    </div>
  )
}

/**
 * Row-shaped loading list. Rows shimmer (sweeping light) instead of
 * pulsing opacity — warmer, more intentional.
 */
export function LoadingRows({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn('space-y-3', className)} aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="noema-skeleton noema-inset flex h-16 items-center gap-3 px-4"
          style={{ opacity: 1 - i * 0.12 }}
        >
          <div className="noema-skeleton h-9 w-9 rounded-lg" aria-hidden="true" />
          <div className="flex-1 space-y-2">
            <div className="noema-skeleton h-3 rounded" style={{ width: `${58 - i * 6}%` }} aria-hidden="true" />
            <div className="noema-skeleton h-2.5 rounded" style={{ width: `${34 - i * 4}%` }} aria-hidden="true" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function ErrorNote({
  message,
  onRetry,
}: {
  message: string
  onRetry?: () => void
}) {
  return (
    <FadeIn
      role="alert"
      className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
      <div className="min-w-0">
        <p className="font-medium text-destructive">Something went wrong</p>
        <p className="mt-0.5 text-muted-foreground">{message}</p>
        {onRetry && (
          <Button variant="outline" size="sm" className="mt-2" onClick={onRetry}>
            Try again
          </Button>
        )}
      </div>
    </FadeIn>
  )
}
