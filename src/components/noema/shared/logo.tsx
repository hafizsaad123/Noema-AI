// Noema AI brand assets — v5 "Fluffy" era.
// IMPORTANT: The mascot and the lockups below are FINAL PNG assets provided
// by the founder (shipped in /public/brand/). They are the single source of
// truth for the brand and must always be rendered as-is — never redrawn,
// approximated or "improved" with SVG, icon fonts or CSS shapes.
//
//   /brand/noema-ai-logo-ink.png    — mascot + "Noema AI" wordmark, ink text
//                                     (#212121) → light surfaces
//   /brand/noema-ai-logo-white.png  — mascot + "Noema AI" wordmark, white text
//                                     → dark surfaces (footer, brand panels)
//   /brand/noema-mascot.png         — compact mascot (icon spots, avatars)
//   /brand/noema-mascot-large.png   — hero mascot (empty states, brand panel)
//
// Sizing: the lockups carry ~11% internal padding and the mascot ~15%, so
// rendered heights are scaled up slightly to match the previous optical size.
'use client'

import { cn } from '@/lib/utils'

const LOGO_INK = '/brand/noema-ai-logo-ink.png'
const LOGO_WHITE = '/brand/noema-ai-logo-white.png'
const MASCOT = '/brand/noema-mascot.png'
const MASCOT_LARGE = '/brand/noema-mascot-large.png'

/** Native aspect ratio (w/h) of the provided lockup PNGs. */
const LOGO_ASPECT = 285 / 90
const LOGO_NATIVE_W = 285
const LOGO_NATIVE_H = 90
const MASCOT_NATIVE = 91
const MASCOT_LARGE_NATIVE = 1254

/**
 * The core mascot mark — the fluffy Noema AI character. Rendered from the
 * provided PNG; never redraw.
 */
export function NoemaMark({
  className,
  size = 24,
}: {
  className?: string
  size?: number
  /** Kept for API compatibility with earlier mark props. */
  rounded?: number
}) {
  const h = Math.round(size * 1.2)
  return (
    <img
      src={MASCOT}
      alt=""
      aria-hidden="true"
      width={MASCOT_NATIVE}
      height={MASCOT_NATIVE}
      loading="eager"
      decoding="async"
      draggable={false}
      className={cn('block shrink-0 select-none', className)}
      style={{ height: h, width: 'auto' }}
    />
  )
}

/** The AI assistant mark — same fluffy mascot, used at assistant touchpoints. */
export function NoemaAiMark({
  className,
  size = 24,
}: {
  className?: string
  size?: number
  rounded?: number
}) {
  return <NoemaMark className={className} size={size} />
}

/**
 * Hero mascot for the big brand moments — empty states, the Ask hero and the
 * auth brand panel. Rendered from the provided large PNG; never redraw.
 */
export function NoemaMascot({
  className,
  size = 64,
}: {
  className?: string
  size?: number
}) {
  const h = Math.round(size * 1.2)
  return (
    <img
      src={MASCOT_LARGE}
      alt=""
      aria-hidden="true"
      width={MASCOT_LARGE_NATIVE}
      height={MASCOT_LARGE_NATIVE}
      loading="lazy"
      decoding="async"
      draggable={false}
      className={cn('block shrink-0 select-none', className)}
      style={{ height: h, width: 'auto' }}
    />
  )
}

/**
 * Noema AI lockup — mascot + "Noema AI" wordmark from the provided PNGs.
 * variant="ink"   → ink wordmark, for light surfaces (default)
 * variant="light" → white wordmark, for dark surfaces (footer, panels)
 */
export function NoemaLogo({
  className,
  markClassName,
  showWord = true,
  size = 24,
  variant = 'ink',
}: {
  className?: string
  markClassName?: string
  showWord?: boolean
  size?: number
  variant?: 'ink' | 'light'
}) {
  if (!showWord) {
    return <NoemaMark className={markClassName ?? className} size={size} />
  }
  const h = Math.round(size * 1.5)
  return (
    <img
      src={variant === 'light' ? LOGO_WHITE : LOGO_INK}
      alt="Noema AI"
      width={LOGO_NATIVE_W}
      height={LOGO_NATIVE_H}
      loading="eager"
      decoding="async"
      draggable={false}
      className={cn('block shrink-0 select-none', markClassName, className)}
      style={{ height: h, width: 'auto' }}
    />
  )
}

/** Alias of NoemaLogo — the brand is now officially "Noema AI". */
export function NoemaAiLogo({
  className,
  markClassName,
  showWord = true,
  size = 24,
  variant = 'ink',
}: {
  className?: string
  markClassName?: string
  showWord?: boolean
  size?: number
  variant?: 'ink' | 'light'
}) {
  return (
    <NoemaLogo
      className={className}
      markClassName={markClassName}
      showWord={showWord}
      size={size}
      variant={variant}
    />
  )
}
