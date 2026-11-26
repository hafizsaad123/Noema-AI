// Whiteboard editor — full-bleed FigJam-style infinite canvas.
//
// Scene model: {objects:[{id,type,x,y,w,h,text,color,x2,y2}]} held in local
// state, debounced-saved to the API (1200ms after the last change). The
// canvas is a transformed world layer (translate + scale); objects render as
// absolutely-positioned elements on top of a shared SVG arrow layer.
//
// Interactions: tools (select/sticky/text/rect/ellipse/arrow), pan (middle
// mouse, space+drag, touch drag in select mode), zoom (cmd/ctrl+wheel),
// drag-to-move, corner resize, inline text editing, undo/redo snapshots,
// keyboard nudges, and best-effort PNG export.
'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import type { LucideIcon } from 'lucide-react'
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Circle,
  Download,
  Loader2,
  Maximize,
  Minus,
  MousePointer2,
  Plus,
  Redo2,
  Square,
  StickyNote,
  Trash2,
  Type,
  Undo2,
} from 'lucide-react'

import { useRouter } from '@/app/router'
import { api, ApiError, authFetch } from '@/lib/noema/client'
import { ErrorNote } from '@/components/noema/shared/states'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import {
  WB_SIZES,
  WB_STICKY_COLORS,
  WB_STICKY_TEXT,
  parseWbScene,
  type WbObject,
} from '@/components/noema/app/whiteboard-types'

// ---------------------------------------------------------------------------
// Types & constants
// ---------------------------------------------------------------------------

type WbTool = 'select' | 'sticky' | 'text' | 'rect' | 'ellipse' | 'arrow'
type SaveState = 'saved' | 'saving' | 'dirty'

interface WhiteboardDetailData {
  whiteboard: { id: string; title: string; data: string; updatedAt: string }
}

interface Pt {
  x: number
  y: number
}

const MIN_ZOOM = 0.25
const MAX_ZOOM = 3
const SAVE_DEBOUNCE_MS = 1200
const HISTORY_LIMIT = 50

const TOOLS: { id: WbTool; icon: LucideIcon; label: string; hint: string }[] = [
  { id: 'select', icon: MousePointer2, label: 'Select', hint: 'click objects to move, resize or edit' },
  { id: 'sticky', icon: StickyNote, label: 'Sticky note', hint: 'click the canvas to place' },
  { id: 'text', icon: Type, label: 'Text', hint: 'click the canvas to place' },
  { id: 'rect', icon: Square, label: 'Rectangle', hint: 'click the canvas to place' },
  { id: 'ellipse', icon: Circle, label: 'Ellipse', hint: 'click the canvas to place' },
  { id: 'arrow', icon: ArrowUpRight, label: 'Arrow', hint: 'click start, then end point' },
]

const SWATCH_NAMES = ['Gold', 'Peach', 'Sage', 'Cream', 'Rose']

function newId(): string {
  try {
    return crypto.randomUUID()
  } catch {
    return `obj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  }
}

function snap(objects: WbObject[]): WbObject[] {
  return objects.map((o) => ({ ...o }))
}

/** Attach transient drag listeners (removed automatically on pointer up). */
function dragListeners(onMove: (ev: PointerEvent) => void): void {
  const onUp = () => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onUp)
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onUp)
}

// ---------------------------------------------------------------------------
// PNG export helpers (canvas 2D — approximate visual fidelity)
// ---------------------------------------------------------------------------

/** Token hex values mirrored from globals.css: the canvas API cannot read CSS vars. */
const EXPORT_BG = '#F7F6F2'
const EXPORT_INK = '#1B1913'
const EXPORT_GOLD = '#B8860B'

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath()
  const withRoundRect = ctx as CanvasRenderingContext2D & {
    roundRect?: (x: number, y: number, w: number, h: number, r?: number) => void
  }
  if (typeof withRoundRect.roundRect === 'function') {
    withRoundRect.roundRect(x, y, w, h, r)
  } else {
    ctx.rect(x, y, w, h)
  }
}

/** Manual word wrap (measured width; long words split into ~14-char chunks). */
function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = []
  for (const para of (text || '').split('\n')) {
    if (!para) {
      lines.push('')
      continue
    }
    let line = ''
    for (const word of para.split(/\s+/)) {
      const candidate = line ? `${line} ${word}` : word
      if (ctx.measureText(candidate).width <= maxWidth) {
        line = candidate
        continue
      }
      if (line) {
        lines.push(line)
        line = ''
      }
      if (ctx.measureText(word).width > maxWidth) {
        let chunk = ''
        for (const ch of word) {
          if (chunk && ctx.measureText(chunk + ch).width > maxWidth) {
            lines.push(chunk)
            chunk = ch
          } else {
            chunk += ch
          }
        }
        line = chunk
      } else {
        line = word
      }
    }
    lines.push(line)
  }
  return lines
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  maxHeight: number,
  font: string,
  lineH: number,
  center = false
): void {
  ctx.font = font
  ctx.textBaseline = 'top'
  ctx.textAlign = center ? 'center' : 'left'
  const maxLines = Math.max(1, Math.floor(maxHeight / lineH))
  const lines = wrapLines(ctx, text, maxWidth).slice(0, maxLines)
  const tx = center ? x + maxWidth / 2 : x
  lines.forEach((ln, i) => ctx.fillText(ln, tx, y + i * lineH))
}

function drawArrowObject(ctx: CanvasRenderingContext2D, o: WbObject, ox: number, oy: number): void {
  const x1 = o.x - ox
  const y1 = o.y - oy
  const x2 = (o.x2 ?? o.x) - ox
  const y2 = (o.y2 ?? o.y) - oy
  const ang = Math.atan2(y2 - y1, x2 - x1)
  const head = 14
  const tipX = x2 - head * 0.6 * Math.cos(ang)
  const tipY = y2 - head * 0.6 * Math.sin(ang)
  ctx.strokeStyle = EXPORT_GOLD
  ctx.fillStyle = EXPORT_GOLD
  ctx.lineWidth = 2.5
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(tipX, tipY)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(x2, y2)
  ctx.lineTo(x2 - head * Math.cos(ang - 0.42), y2 - head * Math.sin(ang - 0.42))
  ctx.lineTo(x2 - head * Math.cos(ang + 0.42), y2 - head * Math.sin(ang + 0.42))
  ctx.closePath()
  ctx.fill()
}

function drawBoxObject(ctx: CanvasRenderingContext2D, o: WbObject, ox: number, oy: number): void {
  const x = o.x - ox
  const y = o.y - oy
  const w = o.w ?? (o.type === 'text' ? WB_SIZES.text.w : o.type === 'sticky' ? WB_SIZES.sticky.w : WB_SIZES.shape.w)
  const h = o.h ?? (o.type === 'text' ? WB_SIZES.text.h : o.type === 'sticky' ? WB_SIZES.sticky.h : WB_SIZES.shape.h)
  if (o.type === 'sticky') {
    ctx.fillStyle = o.color ?? WB_STICKY_COLORS[0]
    roundedRectPath(ctx, x, y, w, h, 10)
    ctx.fill()
    ctx.fillStyle = WB_STICKY_TEXT
    drawWrappedText(ctx, o.text ?? '', x + 12, y + 12, w - 24, h - 24, '14px "Inter", system-ui, sans-serif', 20)
  } else if (o.type === 'text') {
    ctx.fillStyle = EXPORT_INK
    drawWrappedText(ctx, o.text ?? '', x, y, w, h, '600 15px "Inter", system-ui, sans-serif', 22)
  } else {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)'
    ctx.strokeStyle = EXPORT_INK
    ctx.lineWidth = 2
    if (o.type === 'ellipse') {
      ctx.beginPath()
      ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    } else {
      roundedRectPath(ctx, x, y, w, h, 8)
      ctx.fill()
      ctx.stroke()
    }
    if (o.text) {
      ctx.fillStyle = EXPORT_INK
      drawWrappedText(ctx, o.text, x, y + h / 2 - 10, w, h, '12px "Inter", system-ui, sans-serif', 16, true)
    }
  }
}

// ---------------------------------------------------------------------------
// Toolbar primitives
// ---------------------------------------------------------------------------

function ToolbarButton({
  icon: Icon,
  label,
  hint,
  active,
  disabled,
  onClick,
}: {
  icon: LucideIcon
  label: string
  hint?: string
  active?: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={onClick}
          disabled={disabled}
          aria-label={label}
          aria-pressed={active}
          className={cn(
            'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors duration-150 hover:bg-accent/70 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text disabled:opacity-40 disabled:hover:bg-transparent',
            active && 'bg-accent/70 text-foreground'
          )}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{hint ? `${label} — ${hint}` : label}</TooltipContent>
    </Tooltip>
  )
}

function ToolbarSep() {
  return <div className="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden="true" />
}

function ResizeHandle({ onPointerDown }: { onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void }) {
  return (
    <div
      className="noema-wb-handle"
      style={{ right: -5, bottom: -5, cursor: 'nwse-resize', touchAction: 'none' }}
      onPointerDown={onPointerDown}
      aria-hidden="true"
    />
  )
}

// ---------------------------------------------------------------------------
// Editor view
// ---------------------------------------------------------------------------

export function WhiteboardDetail() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const match = router.path.match(/^\/app\/whiteboards\/([^/?#]+)/)
  const id = match?.[1] ?? null

  const detailQuery = useQuery({
    queryKey: ['whiteboard', id],
    queryFn: () => api<WhiteboardDetailData>(`/api/whiteboards/${id}`),
    enabled: !!id,
  })
  const board = detailQuery.data?.whiteboard

  // ---- local state -------------------------------------------------------
  const [title, setTitle] = useState('')
  const [objects, setObjects] = useState<WbObject[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingValue, setEditingValue] = useState('')
  const [tool, setTool] = useState<WbTool>('select')
  const [color, setColor] = useState<string>(WB_STICKY_COLORS[0])
  const [view, setView] = useState({ x: 40, y: 40, zoom: 1 })
  const [arrowStart, setArrowStart] = useState<Pt | null>(null)
  const [arrowCursor, setArrowCursor] = useState<Pt | null>(null)
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [spaceHeld, setSpaceHeld] = useState(false)
  const [past, setPast] = useState<WbObject[][]>([])
  const [future, setFuture] = useState<WbObject[][]>([])
  const [appliedAt, setAppliedAt] = useState<string | null>(null)

  // ---- refs ----------------------------------------------------------------
  // objectsRef/saveStateRef mirror state post-commit and are only read in
  // delayed contexts (save timers, unmount) — never during render. spaceRef
  // and saveTimer are only touched from event handlers and timers.
  const canvasRef = useRef<HTMLDivElement | null>(null)
  const objectsRef = useRef(objects)
  const saveStateRef = useRef(saveState)
  const spaceRef = useRef(false)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastNudgeRef = useRef(0)

  useEffect(() => {
    objectsRef.current = objects
  }, [objects])
  useEffect(() => {
    saveStateRef.current = saveState
  }, [saveState])

  // ---- save plumbing (debounced PATCH) ------------------------------------
  const flushSave = useCallback(async () => {
    if (!id) return
    if (saveTimer.current) clearTimeout(saveTimer.current)
    setSaveState('saving')
    try {
      await api(`/api/whiteboards/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ data: JSON.stringify({ objects: objectsRef.current }) }),
      })
      setSaveState('saved')
      void queryClient.invalidateQueries({ queryKey: ['noema-whiteboards'] })
      void queryClient.invalidateQueries({ queryKey: ['shell-boards'] })
    } catch (err) {
      setSaveState('dirty')
      toast.error(err instanceof ApiError ? err.message : 'Could not save the whiteboard.')
    }
  }, [id, queryClient])

  const touchSave = useCallback(() => {
    setSaveState('dirty')
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => void flushSave(), SAVE_DEBOUNCE_MS)
  }, [flushSave])

  /** Fire-and-forget save for unmount / beforeunload (keepalive survives it). */
  const emergencySave = useCallback(() => {
    if (!id || saveStateRef.current !== 'dirty') return
    void authFetch(`/api/whiteboards/${id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({ data: JSON.stringify({ objects: objectsRef.current }) }),
    }).catch(() => undefined)
  }, [id])

  useEffect(() => {
    const onLeave = () => emergencySave()
    window.addEventListener('beforeunload', onLeave)
    return () => {
      window.removeEventListener('beforeunload', onLeave)
      if (saveTimer.current) clearTimeout(saveTimer.current)
      emergencySave()
    }
  }, [emergencySave])

  // ---- apply server state on load (never clobber local edits) --------------
  if (board && board.updatedAt !== appliedAt && saveState === 'saved') {
    const scene = parseWbScene(board.data)
    setTitle(board.title)
    setObjects(scene.objects)
    setAppliedAt(board.updatedAt)
    setSelectedId(null)
    setEditingId(null)
    setPast([])
    setFuture([])
  }

  // ---- object mutation helpers --------------------------------------------
  // Plain functions with functional setState: safe to call from stale drag
  // closures — they always operate on the latest state.
  const applyObjects = (next: WbObject[]) => {
    setObjects(next)
    touchSave()
  }

  const pushHistory = () => {
    setPast((p) => [...p, snap(objects)].slice(-HISTORY_LIMIT))
    setFuture([])
  }

  const updateObject = (objId: string, patch: Partial<WbObject>) => {
    setObjects((prev) => prev.map((o) => (o.id === objId ? { ...o, ...patch } : o)))
    touchSave()
  }

  const deleteSelected = () => {
    if (!selectedId) return
    const wasEditing = editingId === selectedId
    pushHistory()
    setObjects((prev) => prev.filter((o) => o.id !== selectedId))
    touchSave()
    if (wasEditing) setEditingId(null)
    setSelectedId(null)
  }

  const undo = () => {
    if (!past.length) return
    const last = past[past.length - 1]
    setPast(past.slice(0, -1))
    setFuture([...future, snap(objects)].slice(-HISTORY_LIMIT))
    applyObjects(last)
    setSelectedId(null)
    setEditingId(null)
  }

  const redo = () => {
    if (!future.length) return
    const last = future[future.length - 1]
    setFuture(future.slice(0, -1))
    setPast([...past, snap(objects)].slice(-HISTORY_LIMIT))
    applyObjects(last)
    setSelectedId(null)
    setEditingId(null)
  }

  const nudge = (dx: number, dy: number) => {
    if (!selectedId) return
    const obj = objects.find((o) => o.id === selectedId)
    if (!obj) return
    const now = Date.now()
    if (now - lastNudgeRef.current > 600) pushHistory()
    lastNudgeRef.current = now
    if (obj.type === 'arrow') {
      updateObject(selectedId, { x: obj.x + dx, y: obj.y + dy, x2: (obj.x2 ?? 0) + dx, y2: (obj.y2 ?? 0) + dy })
    } else {
      updateObject(selectedId, { x: obj.x + dx, y: obj.y + dy })
    }
  }

  // ---- coordinate helpers --------------------------------------------------
  const toScene = (e: { clientX: number; clientY: number }): Pt | null => {
    const el = canvasRef.current
    if (!el) return null
    const rect = el.getBoundingClientRect()
    return { x: (e.clientX - rect.left - view.x) / view.zoom, y: (e.clientY - rect.top - view.y) / view.zoom }
  }

  // ---- creation -------------------------------------------------------------
  const beginEdit = (obj: WbObject) => {
    setSelectedId(obj.id)
    setEditingId(obj.id)
    setEditingValue(obj.text ?? '')
  }

  const createObject = (type: Exclude<WbTool, 'select' | 'arrow'>, at: Pt) => {
    const sizes = type === 'sticky' ? WB_SIZES.sticky : type === 'text' ? WB_SIZES.text : WB_SIZES.shape
    const obj: WbObject = {
      id: newId(),
      type,
      x: Math.round(at.x - sizes.w / 2),
      y: Math.round(at.y - sizes.h / 2),
      w: sizes.w,
      h: sizes.h,
      text: '',
      ...(type === 'sticky' ? { color } : {}),
    }
    pushHistory()
    applyObjects([...objects, obj])
    setSelectedId(obj.id)
    setTool('select')
    if (type === 'sticky' || type === 'text') {
      beginEdit(obj)
    }
  }

  const createArrow = (from: Pt, to: Pt) => {
    if (Math.hypot(to.x - from.x, to.y - from.y) < 12) {
      setArrowStart(null)
      setArrowCursor(null)
      return
    }
    const obj: WbObject = { id: newId(), type: 'arrow', x: from.x, y: from.y, x2: to.x, y2: to.y }
    pushHistory()
    applyObjects([...objects, obj])
    setSelectedId(obj.id)
    setTool('select')
    setArrowStart(null)
    setArrowCursor(null)
  }

  const selectTool = (t: WbTool) => {
    setTool(t)
    setArrowStart(null)
    setArrowCursor(null)
  }

  // ---- drag interactions ------------------------------------------------------
  const startPan = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    const start = { px: e.clientX, py: e.clientY, vx: view.x, vy: view.y }
    dragListeners((ev: PointerEvent) => {
      setView((v) => ({ ...v, x: start.vx + (ev.clientX - start.px), y: start.vy + (ev.clientY - start.py) }))
    })
  }

  const startObjectDrag = (e: React.PointerEvent<Element>, obj: WbObject) => {
    if (spaceRef.current || editingId === obj.id) return // let pan / editing win
    if (e.button !== 0 && e.pointerType === 'mouse') return // middle-click bubbles to canvas pan
    e.stopPropagation()
    setSelectedId(obj.id)
    const zoom = view.zoom
    const start = {
      px: e.clientX,
      py: e.clientY,
      x: obj.x,
      y: obj.y,
      x2: obj.x2 ?? obj.x,
      y2: obj.y2 ?? obj.y,
    }
    let pushed = false
    dragListeners((ev: PointerEvent) => {
      const dx = (ev.clientX - start.px) / zoom
      const dy = (ev.clientY - start.py) / zoom
      if (!pushed) {
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return // click-to-select: no history noise
        pushHistory()
        pushed = true
      }
      if (obj.type === 'arrow') {
        updateObject(obj.id, { x: start.x + dx, y: start.y + dy, x2: start.x2 + dx, y2: start.y2 + dy })
      } else {
        updateObject(obj.id, { x: start.x + dx, y: start.y + dy })
      }
    })
  }

  const startResize = (e: React.PointerEvent<HTMLDivElement>, obj: WbObject) => {
    if (spaceRef.current) return
    e.stopPropagation()
    e.preventDefault()
    setSelectedId(obj.id)
    const zoom = view.zoom
    const fallback =
      obj.type === 'sticky' ? WB_SIZES.sticky : obj.type === 'text' ? WB_SIZES.text : WB_SIZES.shape
    const start = { px: e.clientX, py: e.clientY, w: obj.w ?? fallback.w, h: obj.h ?? fallback.h }
    let pushed = false
    dragListeners((ev: PointerEvent) => {
      const dx = (ev.clientX - start.px) / zoom
      const dy = (ev.clientY - start.py) / zoom
      if (!pushed) {
        pushHistory()
        pushed = true
      }
      updateObject(obj.id, { w: Math.max(48, start.w + dx), h: Math.max(32, start.h + dy) })
    })
  }

  const startArrowEndDrag = (e: React.PointerEvent<HTMLDivElement>, obj: WbObject) => {
    if (spaceRef.current) return
    e.stopPropagation()
    e.preventDefault()
    setSelectedId(obj.id)
    const zoom = view.zoom
    const start = { px: e.clientX, py: e.clientY, x2: obj.x2 ?? obj.x, y2: obj.y2 ?? obj.y }
    let pushed = false
    dragListeners((ev: PointerEvent) => {
      const dx = (ev.clientX - start.px) / zoom
      const dy = (ev.clientY - start.py) / zoom
      if (!pushed) {
        pushHistory()
        pushed = true
      }
      updateObject(obj.id, { x2: start.x2 + dx, y2: start.y2 + dy })
    })
  }

  // ---- canvas-level handlers ---------------------------------------------------
  const onCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2) return
    if (e.button === 1 || spaceRef.current || (e.pointerType === 'touch' && tool === 'select')) {
      startPan(e)
      return
    }
    if (e.button !== 0) return
    const pt = toScene(e)
    if (!pt) return
    if (tool !== 'select') {
      if (tool === 'arrow') {
        if (!arrowStart) {
          setArrowStart(pt)
          setArrowCursor(pt)
        } else {
          createArrow(arrowStart, pt)
        }
        return
      }
      createObject(tool, pt)
      return
    }
    // Select tool on empty canvas — deselect (text edits commit via blur).
    setSelectedId(null)
    setEditingId(null)
  }

  const onCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!arrowStart) return
    const pt = toScene(e)
    if (pt) setArrowCursor(pt)
  }

  const onCanvasDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const pt = toScene(e)
    if (!pt) return
    if (tool !== 'select') return
    createObject('sticky', pt)
  }

  // ---- zoom -------------------------------------------------------------------
  const zoomAt = (factor: number) => {
    const el = canvasRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const nz = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.zoom * factor))
    const k = nz / view.zoom
    const cx = rect.width / 2
    const cy = rect.height / 2
    setView({ zoom: nz, x: cx - (cx - view.x) * k, y: cy - (cy - view.y) * k })
  }

  const resetView = () => setView({ x: 40, y: 40, zoom: 1 })

  // Re-subscribed every render so the handler always sees the latest view.
  useEffect(() => {
    const el = canvasRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      if (e.ctrlKey || e.metaKey) {
        const rect = el.getBoundingClientRect()
        const nz = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.zoom * Math.exp(-e.deltaY * 0.0015)))
        const k = nz / view.zoom
        const cx = e.clientX - rect.left
        const cy = e.clientY - rect.top
        setView({ zoom: nz, x: cx - (cx - view.x) * k, y: cy - (cy - view.y) * k })
      } else {
        setView((cur) => ({ ...cur, x: cur.x - e.deltaX, y: cur.y - e.deltaY }))
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  })

  // ---- keyboard ------------------------------------------------------------------
  // Re-subscribed every render so the handler always sees fresh state.
  useEffect(() => {
    const inEditable = (t: EventTarget | null): boolean => {
      const el = t as HTMLElement | null
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
    }
    const inInteractive = (t: EventTarget | null): boolean => {
      const el = t as HTMLElement | null
      return inEditable(t) || (!!el && !!el.closest && !!el.closest('button, [role="toolbar"]'))
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        if (!inInteractive(e.target)) {
          spaceRef.current = true
          setSpaceHeld(true)
        }
        return
      }
      if (inEditable(e.target)) return
      const key = e.key.toLowerCase()
      if ((e.metaKey || e.ctrlKey) && key === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
        return
      }
      if ((e.metaKey || e.ctrlKey) && key === 'y') {
        e.preventDefault()
        redo()
        return
      }
      if (e.key === 'Escape') {
        if (arrowStart) {
          setArrowStart(null)
          setArrowCursor(null)
          return
        }
        setSelectedId(null)
        return
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        e.preventDefault()
        deleteSelected()
        return
      }
      const nudges: Record<string, [number, number]> = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      }
      const n = nudges[e.key]
      if (n && selectedId) {
        e.preventDefault()
        const mult = e.shiftKey ? 10 : 1
        nudge(n[0] * mult, n[1] * mult)
      }
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceRef.current = false
        setSpaceHeld(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  })

  // ---- inline text editing ---------------------------------------------------------
  const commitEdit = () => {
    const editing = editingId
    if (!editing) return
    setEditingId(null)
    const obj = objects.find((o) => o.id === editing)
    if (!obj) return
    if ((obj.text ?? '') === editingValue) return
    // Fresh empty text objects disappear when left blank (FigJam behavior).
    if (obj.type === 'text' && !editingValue.trim() && !(obj.text ?? '').trim()) {
      applyObjects(objects.filter((o) => o.id !== editing))
      return
    }
    pushHistory()
    if (obj.type === 'text') {
      const lines = Math.max(1, editingValue.split('\n').length)
      updateObject(editing, { text: editingValue, h: Math.max(WB_SIZES.text.h, lines * 22) })
    } else {
      updateObject(editing, { text: editingValue })
    }
  }

  const onEditKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.currentTarget.blur() // commits via onBlur
    }
    e.stopPropagation()
  }

  const editFocusRef = useCallback((el: HTMLTextAreaElement | null) => {
    if (!el) return
    el.focus()
    const len = el.value.length
    try {
      el.setSelectionRange(len, len)
    } catch {
      // selection API unavailable — focus is enough
    }
  }, [])

  // ---- title ------------------------------------------------------------------------
  const commitTitle = () => {
    const boardId = id
    if (!boardId) return
    const next = (title.trim() || 'Untitled board').slice(0, 120)
    if (board && next === board.title) return
    setTitle(next)
    void (async () => {
      try {
        await api(`/api/whiteboards/${boardId}`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ title: next }),
        })
        toast.success('Title updated')
        void queryClient.invalidateQueries({ queryKey: ['noema-whiteboards'] })
        void queryClient.invalidateQueries({ queryKey: ['shell-boards'] })
      } catch (err) {
        toast.error(err instanceof ApiError ? err.message : 'Could not save the title.')
        if (board) setTitle(board.title)
      }
    })()
  }

  // ---- sticky color swatches ----------------------------------------------------------
  const setStickyColor = (c: string) => {
    setColor(c)
    const sel = objects.find((o) => o.id === selectedId)
    if (sel && sel.type === 'sticky') {
      pushHistory()
      updateObject(sel.id, { color: c })
    }
  }

  // ---- export PNG ----------------------------------------------------------------------
  const exportPng = () => {
    const objs = objects
    if (!objs.length) {
      toast.error('The board is empty — add something first.')
      return
    }
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const o of objs) {
      if (o.type === 'arrow') {
        minX = Math.min(minX, o.x, o.x2 ?? o.x)
        minY = Math.min(minY, o.y, o.y2 ?? o.y)
        maxX = Math.max(maxX, o.x, o.x2 ?? o.x)
        maxY = Math.max(maxY, o.y, o.y2 ?? o.y)
      } else {
        const w = o.w ?? (o.type === 'text' ? WB_SIZES.text.w : o.type === 'sticky' ? WB_SIZES.sticky.w : WB_SIZES.shape.w)
        const h = o.h ?? (o.type === 'text' ? WB_SIZES.text.h : o.type === 'sticky' ? WB_SIZES.sticky.h : WB_SIZES.shape.h)
        minX = Math.min(minX, o.x)
        minY = Math.min(minY, o.y)
        maxX = Math.max(maxX, o.x + w)
        maxY = Math.max(maxY, o.y + h)
      }
    }
    const pad = 60
    minX -= pad
    minY -= pad
    maxX += pad
    maxY += pad
    const rawW = Math.max(1, maxX - minX)
    const rawH = Math.max(1, maxY - minY)
    const scale = Math.min(1, 6000 / rawW, 6000 / rawH)

    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(rawW * scale)
    canvas.height = Math.ceil(rawH * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      toast.error('Export is not supported in this browser.')
      return
    }
    ctx.scale(scale, scale)
    ctx.fillStyle = EXPORT_BG
    ctx.fillRect(0, 0, rawW, rawH)
    for (const o of objs) if (o.type === 'arrow') drawArrowObject(ctx, o, minX, minY)
    for (const o of objs) if (o.type !== 'arrow') drawBoxObject(ctx, o, minX, minY)

    canvas.toBlob((blob) => {
      if (!blob) {
        toast.error('Could not export the board.')
        return
      }
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'board.png'
      a.click()
      URL.revokeObjectURL(url)
      toast.success('Board exported as PNG')
    }, 'image/png')
  }

  // ---- early states -----------------------------------------------------------------------
  if (!id) {
    return (
      <div className="flex h-full min-h-0 flex-1 flex-col items-center justify-center gap-4 p-6">
        <ErrorNote message="This whiteboard link is not valid." />
        <Button variant="outline" size="sm" onClick={() => router.go('/app/whiteboards')}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to whiteboards
        </Button>
      </div>
    )
  }

  if (detailQuery.isLoading) {
    return (
      <div className="flex h-full min-h-0 flex-1 flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        Loading board…
      </div>
    )
  }

  if (detailQuery.isError) {
    return (
      <div className="flex h-full min-h-0 flex-1 flex-col items-center justify-center gap-4 p-6">
        <ErrorNote message="Could not load this whiteboard." onRetry={() => void detailQuery.refetch()} />
        <Button variant="outline" size="sm" onClick={() => router.go('/app/whiteboards')}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to whiteboards
        </Button>
      </div>
    )
  }

  // ---- derived ------------------------------------------------------------------------------
  const selectedObj = objects.find((o) => o.id === selectedId) ?? null
  const showSwatches = (selectedObj?.type ?? (tool === 'sticky' ? 'sticky' : null)) === 'sticky'

  const arrowLike: WbObject[] = (() => {
    const list = objects.filter((o) => o.type === 'arrow')
    if (arrowStart && arrowCursor) {
      list.push({
        id: '__arrow-preview',
        type: 'arrow',
        x: arrowStart.x,
        y: arrowStart.y,
        x2: arrowCursor.x,
        y2: arrowCursor.y,
      })
    }
    return list
  })()

  const arrowBounds = (() => {
    if (!arrowLike.length) return null
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const a of arrowLike) {
      minX = Math.min(minX, a.x, a.x2 ?? a.x)
      minY = Math.min(minY, a.y, a.y2 ?? a.y)
      maxX = Math.max(maxX, a.x, a.x2 ?? a.x)
      maxY = Math.max(maxY, a.y, a.y2 ?? a.y)
    }
    const pad = 24
    return { minX: minX - pad, minY: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 }
  })()

  // ---- render helpers ---------------------------------------------------------------------------
  const renderObject = (obj: WbObject) => {
    if (obj.type === 'arrow') return null // arrows live in the SVG layer below
    const selected = selectedId === obj.id
    const editing = editingId === obj.id

    const shared = {
      onPointerDown: (e: React.PointerEvent<Element>) => startObjectDrag(e, obj),
      onDoubleClick: (e: React.MouseEvent) => {
        e.stopPropagation()
        beginEdit(obj)
      },
    }

    if (obj.type === 'sticky') {
      return (
        <div
          key={obj.id}
          {...shared}
          className="noema-wb-sticky absolute cursor-move select-none"
          data-selected={selected || undefined}
          style={{
            left: obj.x,
            top: obj.y,
            width: obj.w ?? WB_SIZES.sticky.w,
            height: obj.h ?? WB_SIZES.sticky.h,
            backgroundColor: obj.color ?? WB_STICKY_COLORS[0],
            color: WB_STICKY_TEXT,
          }}
        >
          {editing ? (
            <textarea
              ref={editFocusRef}
              className="h-full w-full resize-none select-text bg-transparent text-[13px] leading-snug outline-none"
              style={{ color: 'inherit', fontFamily: 'inherit' }}
              value={editingValue}
              onChange={(e) => setEditingValue(e.target.value)}
              onBlur={commitEdit}
              onKeyDown={onEditKeyDown}
              onPointerDown={(e) => e.stopPropagation()}
              aria-label="Edit sticky note text"
            />
          ) : (
            <span className="block h-full overflow-hidden text-[13px] leading-snug break-words whitespace-pre-wrap">
              {obj.text || <span className="opacity-45">Double-click to edit</span>}
            </span>
          )}
          {selected && !editing && <ResizeHandle onPointerDown={(e) => startResize(e, obj)} />}
        </div>
      )
    }

    if (obj.type === 'text') {
      return (
        <div
          key={obj.id}
          {...shared}
          className="noema-wb-text absolute cursor-move select-none"
          data-selected={selected || undefined}
          style={{ left: obj.x, top: obj.y, width: obj.w ?? WB_SIZES.text.w, height: obj.h ?? WB_SIZES.text.h }}
        >
          {editing ? (
            <textarea
              ref={editFocusRef}
              className="h-full w-full resize-none select-text bg-transparent text-[15px] leading-tight outline-none"
              style={{ color: 'inherit', fontFamily: 'inherit' }}
              value={editingValue}
              onChange={(e) => setEditingValue(e.target.value)}
              onBlur={commitEdit}
              onKeyDown={onEditKeyDown}
              onPointerDown={(e) => e.stopPropagation()}
              aria-label="Edit text"
            />
          ) : (
            <span className="block h-full overflow-hidden text-[15px] leading-snug break-words whitespace-pre-wrap">
              {obj.text || <span className="opacity-40">Type…</span>}
            </span>
          )}
          {selected && !editing && <ResizeHandle onPointerDown={(e) => startResize(e, obj)} />}
        </div>
      )
    }

    return (
      <div
        key={obj.id}
        {...shared}
        className={cn(
          'noema-wb-shape absolute flex cursor-move select-none items-center justify-center',
          obj.type === 'ellipse' && 'rounded-full'
        )}
        data-selected={selected || undefined}
        style={{ left: obj.x, top: obj.y, width: obj.w ?? WB_SIZES.shape.w, height: obj.h ?? WB_SIZES.shape.h }}
      >
        {editing ? (
          <textarea
            ref={editFocusRef}
            className="h-full w-full resize-none select-text bg-transparent text-center text-xs leading-snug outline-none"
            style={{ color: 'inherit', fontFamily: 'inherit' }}
            value={editingValue}
            onChange={(e) => setEditingValue(e.target.value)}
            onBlur={commitEdit}
            onKeyDown={onEditKeyDown}
            onPointerDown={(e) => e.stopPropagation()}
            aria-label="Edit shape label"
          />
        ) : (
          obj.text && (
            <span className="max-h-full overflow-hidden px-2 text-center text-xs leading-snug break-words text-foreground/80">
              {obj.text}
            </span>
          )
        )}
        {selected && !editing && <ResizeHandle onPointerDown={(e) => startResize(e, obj)} />}
      </div>
    )
  }

  // ---- render ------------------------------------------------------------------------------------
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      {/* Top toolbar — horizontally scrollable on small screens */}
      <div
        role="toolbar"
        aria-label="Whiteboard toolbar"
        aria-orientation="horizontal"
        className="noema-scroll flex h-12 shrink-0 items-center gap-1 overflow-x-auto border-b border-border bg-card/70 px-1.5 backdrop-blur-md"
      >
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => router.go('/app/whiteboards')}
              className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-sm text-muted-foreground transition-colors duration-150 hover:bg-accent/70 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text"
              aria-label="Back to whiteboards"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Whiteboards</span>
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Back to whiteboards</TooltipContent>
        </Tooltip>

        <ToolbarSep />

        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
          className="noema-inline-edit w-36 shrink-0 border-0 bg-transparent text-sm font-medium text-foreground outline-none sm:w-60"
          aria-label="Whiteboard title"
          maxLength={120}
        />

        <ToolbarSep />

        {TOOLS.map((t) => (
          <ToolbarButton
            key={t.id}
            icon={t.icon}
            label={t.label}
            hint={t.hint}
            active={tool === t.id}
            onClick={() => selectTool(t.id)}
          />
        ))}

        {showSwatches && (
          <>
            <ToolbarSep />
            {WB_STICKY_COLORS.map((c, i) => (
              <Tooltip key={c}>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => setStickyColor(c)}
                    aria-label={`Sticky note color: ${SWATCH_NAMES[i]}`}
                    className={cn(
                      'h-5 w-5 shrink-0 rounded-md border border-border transition-transform duration-150 hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text',
                      color === c && 'ring-2 ring-brand ring-offset-1 ring-offset-card'
                    )}
                    style={{ backgroundColor: c }}
                  />
                </TooltipTrigger>
                <TooltipContent side="bottom">Sticky color — {SWATCH_NAMES[i]}</TooltipContent>
              </Tooltip>
            ))}
          </>
        )}

        <ToolbarSep />

        <ToolbarButton
          icon={Undo2}
          label="Undo"
          hint="Cmd/Ctrl+Z"
          disabled={!past.length}
          onClick={undo}
        />
        <ToolbarButton
          icon={Redo2}
          label="Redo"
          hint="Shift+Cmd/Ctrl+Z"
          disabled={!future.length}
          onClick={redo}
        />
        <ToolbarButton
          icon={Trash2}
          label="Delete selected"
          hint="Delete or Backspace"
          disabled={!selectedId}
          onClick={deleteSelected}
        />

        <div className="flex-1" />

        <ToolbarButton icon={Minus} label="Zoom out" onClick={() => zoomAt(1 / 1.25)} />
        <button
          type="button"
          onClick={resetView}
          className="noema-count shrink-0 px-1 text-xs tabular-nums text-muted-foreground transition-colors hover:text-foreground"
          aria-label="Reset zoom to 100 percent"
        >
          {Math.round(view.zoom * 100)}%
        </button>
        <ToolbarButton icon={Plus} label="Zoom in" onClick={() => zoomAt(1.25)} />
        <ToolbarButton icon={Maximize} label="Reset view" hint="reset zoom to 100%" onClick={resetView} />

        <ToolbarSep />

        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={exportPng}
              className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-sm text-muted-foreground transition-colors duration-150 hover:bg-accent/70 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-text"
              aria-label="Export board as PNG"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span className="hidden lg:inline">Export PNG</span>
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Export board as PNG image</TooltipContent>
        </Tooltip>

        <ToolbarSep />

        {saveState === 'saving' ? (
          <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            Saving…
          </span>
        ) : saveState === 'saved' ? (
          <span className="flex shrink-0 items-center gap-1.5 text-xs text-brand-text" aria-live="polite">
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            Saved
          </span>
        ) : (
          <span className="shrink-0 text-xs text-muted-foreground" aria-live="polite">
            Unsaved changes
          </span>
        )}
      </div>

      {/* Canvas */}
      <div
        ref={canvasRef}
        className={cn('noema-wb-canvas', spaceHeld && 'cursor-grab')}
        onPointerDown={onCanvasPointerDown}
        onPointerMove={onCanvasPointerMove}
        onDoubleClick={onCanvasDoubleClick}
        role="application"
        aria-label={`Whiteboard canvas: ${title || 'Untitled board'}`}
      >
        {/* World layer — everything below sits in scene coordinates */}
        <div
          className="absolute left-0 top-0 select-none"
          style={{
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
            transformOrigin: '0 0',
          }}
        >
          {/* Arrow layer (single SVG under all objects) */}
          {arrowBounds && (
            <svg
              className="absolute select-none"
              style={{
                left: arrowBounds.minX,
                top: arrowBounds.minY,
                width: arrowBounds.w,
                height: arrowBounds.h,
                overflow: 'visible',
              }}
              aria-label="Arrows"
            >
              {arrowLike.map((a) => {
                const preview = a.id === '__arrow-preview'
                const x1 = a.x - arrowBounds.minX
                const y1 = a.y - arrowBounds.minY
                const x2 = (a.x2 ?? a.x) - arrowBounds.minX
                const y2 = (a.y2 ?? a.y) - arrowBounds.minY
                const selected = selectedId === a.id && !preview
                const stroke = selected ? 'var(--brand)' : 'var(--brand-deep)'
                const ang = Math.atan2(y2 - y1, x2 - x1)
                const head = 13
                const shaftX = x2 - head * 0.7 * Math.cos(ang)
                const shaftY = y2 - head * 0.7 * Math.sin(ang)
                return (
                  <g key={a.id} onPointerDown={preview ? undefined : (e) => startObjectDrag(e, a)}>
                    {/* fat invisible line = hit area */}
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      strokeWidth={16}
                      stroke="transparent"
                      style={{ pointerEvents: preview ? 'none' : 'stroke', cursor: 'move' }}
                    />
                    <line
                      x1={x1}
                      y1={y1}
                      x2={shaftX}
                      y2={shaftY}
                      strokeWidth={selected ? 3 : 2}
                      strokeLinecap="round"
                      strokeDasharray={preview ? '6 4' : undefined}
                      style={{ stroke, pointerEvents: 'none' }}
                    />
                    <polygon
                      points={`${x2},${y2} ${x2 - head * Math.cos(ang - 0.45)},${y2 - head * Math.sin(ang - 0.45)} ${x2 - head * Math.cos(ang + 0.45)},${y2 - head * Math.sin(ang + 0.45)}`}
                      style={{ fill: stroke, pointerEvents: 'none' }}
                    />
                  </g>
                )
              })}
            </svg>
          )}

          {/* Box + text objects */}
          {objects.map((obj) => renderObject(obj))}

          {/* Selected arrow endpoint handle */}
          {selectedObj?.type === 'arrow' && (
            <div
              className="noema-wb-handle"
              style={{ left: (selectedObj.x2 ?? 0) - 5, top: (selectedObj.y2 ?? 0) - 5, cursor: 'move', touchAction: 'none' }}
              onPointerDown={(e) => startArrowEndDrag(e, selectedObj)}
              aria-hidden="true"
            />
          )}
        </div>

        {/* Empty-board hint — dismisses as soon as the first object exists */}
        {objects.length === 0 && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
            <p className="rounded-full border border-border bg-card/80 px-4 py-2 text-sm text-muted-foreground backdrop-blur-md">
              Double-click anywhere to add a sticky
            </p>
          </div>
        )}

        {/* Controls hint */}
        <p className="pointer-events-none absolute bottom-3 left-3 z-10 hidden rounded-full border border-border bg-card/70 px-3 py-1.5 text-xs text-muted-foreground backdrop-blur-md sm:block">
          Drag objects to move · Scroll to pan · Cmd/Ctrl+scroll to zoom · Space+drag to pan freely
        </p>
      </div>
    </div>
  )
}
