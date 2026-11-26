// NOEMA v4 motion system — spring physics, staggered reveals, view transitions.
// One source of truth for timing curves so every surface moves in kind.
// Springs for interaction (snappy), curves for travel (smooth), and
// scroll-triggered reveals that respect prefers-reduced-motion.
'use client'

import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import {
  motion,
  useInView,
  useReducedMotion,
  useSpring,
  useTransform,
  useMotionValue,
  animate,
  type HTMLMotionProps,
} from 'framer-motion'
import { cn } from '@/lib/utils'

/** Signature easing — decelerate fast, land soft (matches CSS cubic-bezier(.32,.72,0,1)) */
export const EASE = [0.32, 0.72, 0, 1] as const

/** Standard spring for micro-interactions */
export const SPRING = { type: 'spring' as const, stiffness: 380, damping: 32, mass: 0.9 }

/** Gentle spring for larger surfaces (panels, sheets) */
export const SPRING_SOFT = { type: 'spring' as const, stiffness: 260, damping: 30 }

/** Springy pop with overshoot — menus, toasts, confirmation chips */
export const SPRING_POP = { type: 'spring' as const, stiffness: 420, damping: 24, mass: 0.8 }

/* ------------------------------------------------------------------ */
/* Reveal — fade + rise when scrolled into view                        */
/* ------------------------------------------------------------------ */

export function Reveal({
  children,
  delay = 0,
  y = 18,
  once = true,
  className,
  as = 'div',
  ...rest
}: {
  children: ReactNode
  delay?: number
  y?: number
  once?: boolean
  className?: string
  as?: 'div' | 'section' | 'span' | 'li' | 'article'
} & Omit<HTMLMotionProps<'div'>, 'children'>) {
  const reduced = useReducedMotion()
  const MotionTag = (motion[as] ?? motion.div) as typeof motion.div
  return (
    <MotionTag
      className={className}
      initial={reduced ? false : { opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once, margin: '-40px' }}
      transition={{ duration: 0.55, delay, ease: EASE }}
      {...rest}
    >
      {children}
    </MotionTag>
  )
}

/* ------------------------------------------------------------------ */
/* Stagger — orchestrated entrance for groups of items                 */
/* ------------------------------------------------------------------ */

export function Stagger({
  children,
  className,
  delay = 0,
  gap = 0.06,
  y = 14,
  as = 'div',
}: {
  children: ReactNode
  className?: string
  delay?: number
  gap?: number
  y?: number
  as?: 'div' | 'ul' | 'section'
}) {
  const reduced = useReducedMotion()
  const MotionTag = motion[as] ?? motion.div
  return (
    <MotionTag
      className={className}
      initial={reduced ? false : 'hidden'}
      whileInView="show"
      viewport={{ once: true, margin: '-30px' }}
      variants={{
        hidden: {},
        show: { transition: { staggerChildren: gap, delayChildren: delay } },
      }}
    >
      {children}
    </MotionTag>
  )
}

export function StaggerItem({
  children,
  className,
  y = 14,
  as = 'div',
}: {
  children: ReactNode
  className?: string
  y?: number
  as?: 'div' | 'li' | 'article'
}) {
  const reduced = useReducedMotion()
  const MotionTag = motion[as] ?? motion.div
  return (
    <MotionTag
      className={className}
      variants={
        reduced
          ? undefined
          : {
              hidden: { opacity: 0, y },
              show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } },
            }
      }
    >
      {children}
    </MotionTag>
  )
}

/* ------------------------------------------------------------------ */
/* PageFade — content-area transition between app views                */
/* ------------------------------------------------------------------ */

export function PageFade({
  children,
  className,
  keyId,
}: {
  children: ReactNode
  className?: string
  keyId?: string
}) {
  return (
    <motion.div
      key={keyId}
      className={className}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: 0.32, ease: EASE }}
    >
      {children}
    </motion.div>
  )
}

/* ------------------------------------------------------------------ */
/* AnimatedNumber — counts up when scrolled into view                  */
/* ------------------------------------------------------------------ */

export function AnimatedNumber({
  value,
  duration = 1.1,
  format,
  className,
}: {
  value: number
  duration?: number
  format?: (n: number) => string
  className?: string
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const inView = useInView(ref, { once: true, margin: '-20px' })
  const reduced = useReducedMotion()
  const [animated, setAnimated] = useState(0)
  // Reduced motion: show the final value immediately, no counting.
  const shown = reduced ? value : animated

  useEffect(() => {
    if (!inView || reduced) return
    const controls = animate(0, value, {
      duration,
      ease: EASE,
      onUpdate: (v) => setAnimated(v),
    })
    return () => controls.stop()
  }, [inView, value, duration, reduced])

  return (
    <span ref={ref} className={cn('noema-count', className)}>
      {format ? format(shown) : Math.round(shown).toLocaleString()}
    </span>
  )
}

/* ------------------------------------------------------------------ */
/* HoverGlow card — pointer-tracking interior light (--mx/--my)        */
/* ------------------------------------------------------------------ */

export function HoverGlow({
  children,
  className,
  as: Tag = 'div',
}: {
  children: ReactNode
  className?: string
  as?: 'div' | 'article' | 'a'
}) {
  const ref = useRef<HTMLDivElement>(null)
  const mx = useMotionValue(50)
  const my = useMotionValue(0)
  const sx = useSpring(mx, { stiffness: 220, damping: 26 })
  const sy = useSpring(my, { stiffness: 220, damping: 26 })

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const onMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect()
      mx.set(((e.clientX - rect.left) / rect.width) * 100)
      my.set(((e.clientY - rect.top) / rect.height) * 100)
    }
    el.addEventListener('pointermove', onMove)
    return () => el.removeEventListener('pointermove', onMove)
  }, [mx, my])

  const left = useTransform(sx, (v) => `${v}%`)
  const top = useTransform(sy, (v) => `${v}%`)

  return (
    <Tag
      ref={ref as never}
      className={cn('noema-card group', className)}
      style={{ ['--mx' as never]: left, ['--my' as never]: top }}
    >
      {children}
    </Tag>
  )
}

/* ------------------------------------------------------------------ */
/* FadeIn — simple mount entrance (no viewport dependency)             */
/* ------------------------------------------------------------------ */

export function FadeIn({
  children,
  delay = 0,
  y = 8,
  className,
  ...rest
}: {
  children: ReactNode
  delay?: number
  y?: number
  className?: string
} & Omit<HTMLMotionProps<'div'>, 'children'>) {
  const reduced = useReducedMotion()
  return (
    <motion.div
      className={className}
      initial={reduced ? false : { opacity: 0, y }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay, ease: EASE }}
      {...rest}
    >
      {children}
    </motion.div>
  )
}

/* ------------------------------------------------------------------ */
/* WordReveal — headline words stagger in with a soft blur-to-sharp     */
/* entrance. The signature hero animation.                             */
/* ------------------------------------------------------------------ */

export function WordReveal({
  text,
  className,
  wordClassName,
  delay = 0,
  gap = 0.055,
}: {
  text: string
  className?: string
  wordClassName?: string
  delay?: number
  gap?: number
}) {
  const reduced = useReducedMotion()
  const words = text.split(' ')
  if (reduced) return <span className={className}>{text}</span>
  return (
    <span className={cn('inline-block', className)} aria-label={text}>
      {words.map((word, i) => (
        <span key={`${word}-${i}`} className="inline-block overflow-visible" aria-hidden="true">
          <motion.span
            className={cn('inline-block', wordClassName)}
            initial={{ opacity: 0, y: '0.55em', filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={{ duration: 0.72, delay: delay + i * gap, ease: EASE }}
          >
            {word}
            {i < words.length - 1 ? '\u00A0' : ''}
          </motion.span>
        </span>
      ))}
    </span>
  )
}

/* ------------------------------------------------------------------ */
/* Magnetic — element leans toward the pointer while hovered, springs   */
/* back on leave. Wrap primary CTAs. maxShift in px (6–10 is plenty).  */
/* ------------------------------------------------------------------ */

export function Magnetic({
  children,
  className,
  maxShift = 8,
}: {
  children: ReactNode
  className?: string
  maxShift?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion()
  const x = useSpring(0, { stiffness: 300, damping: 22, mass: 0.6 })
  const y = useSpring(0, { stiffness: 300, damping: 22, mass: 0.6 })

  useEffect(() => {
    if (reduced) return
    const el = ref.current
    if (!el) return
    const onMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect()
      const dx = (e.clientX - rect.left) / rect.width - 0.5
      const dy = (e.clientY - rect.top) / rect.height - 0.5
      x.set(dx * maxShift)
      y.set(dy * maxShift)
    }
    const onLeave = () => {
      x.set(0)
      y.set(0)
    }
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerleave', onLeave)
    return () => {
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerleave', onLeave)
    }
  }, [x, y, maxShift, reduced])

  return (
    <motion.div ref={ref} className={cn('inline-block', className)} style={{ x, y }}>
      {children}
    </motion.div>
  )
}

/* ------------------------------------------------------------------ */
/* Tilt — subtle 3D perspective tilt on hover (max ~5deg). Pairs with   */
/* the .noema-tilt CSS plane; children get translateZ pop.             */
/* ------------------------------------------------------------------ */

export function Tilt({
  children,
  className,
  max = 5,
}: {
  children: ReactNode
  className?: string
  max?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion()
  const sx = useSpring(0, { stiffness: 260, damping: 22 })
  const sy = useSpring(0, { stiffness: 260, damping: 22 })

  useEffect(() => {
    if (reduced) return
    const el = ref.current
    if (!el) return
    const onMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect()
      const px = (e.clientX - rect.left) / rect.width - 0.5
      const py = (e.clientY - rect.top) / rect.height - 0.5
      sy.set(-px * max) // horizontal pointer → rotateY
      sx.set(py * max) // vertical pointer → rotateX
    }
    const onLeave = () => {
      sx.set(0)
      sy.set(0)
    }
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerleave', onLeave)
    return () => {
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerleave', onLeave)
    }
  }, [sx, sy, max, reduced])

  const tx = useTransform(sx, (v) => `${v}deg`)
  const ty = useTransform(sy, (v) => `${v}deg`)

  return (
    <div
      ref={ref}
      className={cn('noema-tilt', className)}
      style={{ ['--tx' as never]: tx, ['--ty' as never]: ty }}
    >
      {children}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Typewriter — cycles through phrases with a typing / deleting rhythm */
/* and a blinking gold caret. For hero subtitles and AI placeholders.  */
/* ------------------------------------------------------------------ */

export function Typewriter({
  phrases,
  className,
  typeSpeed = 42,
  deleteSpeed = 24,
  holdMs = 1700,
}: {
  phrases: string[]
  className?: string
  typeSpeed?: number
  deleteSpeed?: number
  holdMs?: number
}) {
  const reduced = useReducedMotion()
  const [index, setIndex] = useState(0)
  const [text, setText] = useState('')
  const [phase, setPhase] = useState<'typing' | 'holding' | 'deleting'>('typing')

  useEffect(() => {
    if (reduced) return
    const current = phrases[index % phrases.length]
    let timer: ReturnType<typeof setTimeout>

    if (phase === 'typing') {
      if (text.length < current.length) {
        timer = setTimeout(() => setText(current.slice(0, text.length + 1)), typeSpeed)
      } else {
        timer = setTimeout(() => setPhase('deleting'), holdMs)
      }
    } else if (phase === 'deleting') {
      if (text.length > 0) {
        timer = setTimeout(() => setText(current.slice(0, text.length - 1)), deleteSpeed)
      } else {
        timer = setTimeout(() => {
          setIndex((i) => (i + 1) % phrases.length)
          setPhase('typing')
        }, 90)
      }
    }
    return () => clearTimeout(timer)
  }, [text, phase, index, phrases, typeSpeed, deleteSpeed, holdMs, reduced])

  if (reduced) {
    return (
      <span className={className}>
        {phrases[0]}
        <span className="noema-caret" aria-hidden="true" />
      </span>
    )
  }

  return (
    <span className={className} aria-live="polite">
      {text}
      <span className="noema-caret" aria-hidden="true" />
    </span>
  )
}

/* ------------------------------------------------------------------ */
/* ScrollProgress — a hairline gold bar tracking scroll position at    */
/* the top of a scroll container or the window.                        */
/* ------------------------------------------------------------------ */

export function ScrollProgress({
  children,
  containerRef,
  className,
}: {
  children?: ReactNode
  containerRef?: RefObject<HTMLElement | null>
  className?: string
}) {
  const reduced = useReducedMotion()
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    if (reduced) return
    const target: HTMLElement | Window = containerRef?.current ?? window
    const onScroll = () => {
      if (containerRef?.current) {
        const el = containerRef.current
        const max = el.scrollHeight - el.clientHeight
        setProgress(max > 0 ? Math.min(1, el.scrollTop / max) : 0)
      } else {
        const max = document.documentElement.scrollHeight - window.innerHeight
        setProgress(max > 0 ? Math.min(1, window.scrollY / max) : 0)
      }
    }
    onScroll()
    target.addEventListener('scroll', onScroll, { passive: true })
    return () => target.removeEventListener('scroll', onScroll)
  }, [containerRef, reduced])

  if (reduced) return null

  return (
    <div
      className={cn('pointer-events-none absolute inset-x-0 top-0 z-50 h-[2px]', className)}
      aria-hidden="true"
    >
      <div
        className="h-full origin-left bg-gradient-to-r from-[var(--brand)] to-[var(--brand-deep)] shadow-[0_0_10px_color-mix(in_srgb,var(--brand)_50%,transparent)]"
        style={{ transform: `scaleX(${progress})`, transition: 'transform 120ms linear' }}
      />
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Parallax — decor layers drift at a different rate while scrolling   */
/* ------------------------------------------------------------------ */

export function Parallax({
  children,
  className,
  strength = 40,
}: {
  children: ReactNode
  className?: string
  strength?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion()
  const [offset, setOffset] = useState(0)

  useEffect(() => {
    if (reduced) return
    let raf = 0
    const onScroll = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const el = ref.current
        if (!el) return
        const rect = el.getBoundingClientRect()
        const center = rect.top + rect.height / 2 - window.innerHeight / 2
        setOffset((-center / window.innerHeight) * strength)
      })
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(raf)
    }
  }, [strength, reduced])

  return (
    <div
      ref={ref}
      className={className}
      style={reduced ? undefined : { transform: `translateY(${offset}px)` }}
      aria-hidden="true"
    >
      {children}
    </div>
  )
}
