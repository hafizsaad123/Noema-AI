// Shared status indicators for the NOEMA workspace.
'use client'

import { LucideIcon, FileText, Globe, Upload, Image as ImageIcon, Bot, Loader2, CheckCircle2, AlertTriangle, Clock } from 'lucide-react'
import { cn } from '@/lib/utils'

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const map: Record<string, { label: string; cls: string; icon?: LucideIcon; pulse?: boolean }> = {
    pending: { label: 'Pending', cls: 'bg-muted text-muted-foreground border-border', icon: Clock },
    processing: { label: 'Processing', cls: 'bg-primary/10 text-brand-text border-primary/25', icon: Loader2, pulse: true },
    ready: { label: 'Ready', cls: 'bg-[#0E7A4B]/10 text-[#0E7A4B] border-[#0E7A4B]/25', icon: CheckCircle2 },
    failed: { label: 'Failed', cls: 'bg-destructive/10 text-destructive border-destructive/25', icon: AlertTriangle },
    queued: { label: 'Queued', cls: 'bg-muted text-muted-foreground border-border', icon: Clock },
    running: { label: 'Running', cls: 'bg-primary/10 text-brand-text border-primary/25', icon: Loader2, pulse: true },
    waiting_approval: { label: 'Needs approval', cls: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30', icon: Clock },
    completed: { label: 'Completed', cls: 'bg-[#0E7A4B]/10 text-[#0E7A4B] border-[#0E7A4B]/25', icon: CheckCircle2 },
    cancelled: { label: 'Cancelled', cls: 'bg-muted text-muted-foreground border-border' },
    skipped: { label: 'Skipped', cls: 'bg-muted text-muted-foreground border-border' },
    proposed: { label: 'Proposed', cls: 'bg-muted text-muted-foreground border-border' },
    accepted: { label: 'Accepted', cls: 'bg-[#0E7A4B]/10 text-[#0E7A4B] border-[#0E7A4B]/25' },
    superseded: { label: 'Superseded', cls: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30' },
    reversed: { label: 'Reversed', cls: 'bg-destructive/10 text-destructive border-destructive/25' },
    active: { label: 'Active', cls: 'bg-[#0E7A4B]/10 text-[#0E7A4B] border-[#0E7A4B]/25' },
    paused: { label: 'Paused', cls: 'bg-muted text-muted-foreground border-border' },
  }
  const entry = map[status] ?? { label: status, cls: 'bg-muted text-muted-foreground border-border' }
  const Icon = entry.icon
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium',
        entry.cls,
        className
      )}
    >
      {Icon && <Icon className={cn('h-3 w-3', entry.pulse && 'noema-pulse animate-spin')} aria-hidden="true" />}
      {entry.label}
    </span>
  )
}

const TYPE_ICONS: Record<string, LucideIcon> = {
  note: FileText,
  url: Globe,
  file: Upload,
  image: ImageIcon,
  'agent-report': Bot,
  document: FileText,
}

export function ContentTypeIcon({ type, className }: { type: string; className?: string }) {
  const Icon = TYPE_ICONS[type] ?? FileText
  return <Icon className={cn('h-4 w-4 text-muted-foreground', className)} aria-hidden="true" />
}

export const TYPE_LABELS: Record<string, string> = {
  note: 'Note',
  url: 'Web page',
  file: 'File',
  image: 'Image',
  'agent-report': 'Agent report',
  document: 'Document',
}
