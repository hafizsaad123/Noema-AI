// Whiteboard scene model — shared by the REST API (starter templates are
// serialized into the `data` column) and the client views (list + editor).
// Pure data only: no client or server-only imports, so both sides can use it.

export type WbObjectType = 'sticky' | 'text' | 'rect' | 'ellipse' | 'arrow'

export interface WbObject {
  id: string
  type: WbObjectType
  x: number
  y: number
  w?: number
  h?: number
  text?: string
  color?: string
  x2?: number
  y2?: number
}

export interface WbScene {
  objects: WbObject[]
  meta?: Record<string, unknown>
}

/** Starter-scene template keys understood by the create API. */
export type WbTemplateKey = 'org-chart' | 'action-plan' | 'journey'

/** Sticky-note pastels — content colors, not chrome. */
export const WB_STICKY_COLORS = ['#FFE9A8', '#FFD9C7', '#D9E9CE', '#FFF4D6', '#F9D3D9'] as const

/** Ink used for text sitting on sticky fills. */
export const WB_STICKY_TEXT = '#2A2308'

/** Default footprint per object type. */
export const WB_SIZES = {
  sticky: { w: 200, h: 180 },
  text: { w: 220, h: 40 },
  shape: { w: 200, h: 140 },
} as const

const OBJECT_TYPES = new Set<string>(['sticky', 'text', 'rect', 'ellipse', 'arrow'])

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/**
 * Tolerant scene parser — accepts `{objects:[...]}`, a raw `[...]` array or
 * junk/null; always returns a usable WbScene with sanitized objects.
 */
export function parseWbScene(raw: string | null | undefined): WbScene {
  let parsed: unknown = null
  if (raw) {
    try {
      parsed = JSON.parse(raw)
    } catch {
      parsed = null
    }
  }
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { objects?: unknown }).objects)
      ? (parsed as { objects: unknown[] }).objects
      : []

  const objects: WbObject[] = []
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const o = item as Record<string, unknown>
    if (typeof o.type !== 'string' || !OBJECT_TYPES.has(o.type)) continue
    const obj: WbObject = {
      id: typeof o.id === 'string' && o.id ? o.id : `obj-${objects.length}-${Math.random().toString(36).slice(2, 8)}`,
      type: o.type as WbObjectType,
      x: finite(o.x) ?? 0,
      y: finite(o.y) ?? 0,
    }
    const w = finite(o.w)
    if (w !== null) obj.w = w
    const h = finite(o.h)
    if (h !== null) obj.h = h
    if (typeof o.text === 'string') obj.text = o.text
    if (typeof o.color === 'string') obj.color = o.color
    const x2 = finite(o.x2)
    if (x2 !== null) obj.x2 = x2
    const y2 = finite(o.y2)
    if (y2 !== null) obj.y2 = y2
    objects.push(obj)
  }
  return { objects }
}
