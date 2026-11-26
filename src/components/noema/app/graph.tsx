// Knowledge graph — the living map of everything the workspace knows.
//
// A force-directed canvas (custom physics, no external libs): drag nodes,
// pan, zoom, filter, search. Connections come from three origins —
// Noema AI (dashed), you (solid), and structure (thin, from project
// membership). "Auto-connect" lets Noema AI wire the missing links;
// Connect mode lets a human do it by hand.
'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import type { LucideIcon } from 'lucide-react'
import {
  FileText,
  FolderKanban,
  Link2,
  Loader2,
  Maximize2,
  MessageSquareText,
  NotebookPen,
  Network,
  Search,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
  Unlink,
} from 'lucide-react'

import { useRouter } from '@/app/router'
import { useSessionStore } from '@/app/session-store'
import { api, jsonBody } from '@/lib/noema/client'
import { NoemaAiMark } from '@/components/noema/shared/logo'
import { AnimatedNumber, Reveal } from '@/components/noema/shared/motion'
import { PageHeader, StatTile } from '@/components/noema/shared/page'
import { ErrorNote } from '@/components/noema/shared/states'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

// ---------------------------------------------------------------------------
// Types (API shape — dates arrive as ISO strings)
// ---------------------------------------------------------------------------

type NodeType = 'note' | 'project' | 'document'
type EdgeOrigin = 'system' | 'ai' | 'user'

interface GNode {
  id: string
  type: NodeType
  title: string
  summary: string | null
  color: string | null
  status: string
  projectId: string | null
  aiCreated: boolean
  tags: string[]
  createdAt: string
  updatedAt: string
}
interface GEdge {
  id: string
  fromId: string
  toId: string
  fromType: NodeType
  toType: NodeType
  kind: 'related' | 'similar' | 'supports' | 'part-of' | 'contradicts'
  origin: EdgeOrigin
  reason: string | null
  confidence: number
  createdAt: string | null
}
interface GraphData {
  nodes: GNode[]
  edges: GEdge[]
  stats: { nodes: number; edges: number; ai: number; user: number; system: number; orphans: number; byType: Record<NodeType, number> }
}

const TYPE_META: Record<NodeType, { label: string; plural: string; fill: string; icon: LucideIcon; path: (id: string) => string }> = {
  note: { label: 'Note', plural: 'Notes', fill: 'var(--primary)', icon: NotebookPen, path: (id) => `/app/knowledge/${id}` },
  project: { label: 'Project', plural: 'Projects', fill: '#B8860B', icon: FolderKanban, path: (id) => `/app/projects/${id}` },
  document: { label: 'Document', plural: 'Documents', fill: '#C2410C', icon: FileText, path: (id) => `/app/documents/${id}` },
}

const KIND_LABEL: Record<GEdge['kind'], string> = {
  related: 'Related',
  similar: 'Similar',
  supports: 'Supports',
  contradicts: 'Contradicts',
  'part-of': 'Part of',
}

const ORIGIN_META: Record<EdgeOrigin, { label: string; hint: string }> = {
  ai: { label: 'Noema AI', hint: 'Discovered by Noema AI' },
  user: { label: 'You', hint: 'Connected by you' },
  system: { label: 'Structure', hint: 'From project membership' },
}

// ---------------------------------------------------------------------------
// Simulation
// ---------------------------------------------------------------------------

interface SimNode { x: number; y: number; vx: number; vy: number }

const REPULSION = 4600
const SPRING_K = 0.055
const CENTER_K = 0.016
const DAMPING = 0.85
const ALPHA_DECAY = 0.965

/** Middle-ellipsis — keeps the distinctive head and tail of long titles. */
function shortLabel(t: string): string {
  if (t.length <= 28) return t
  if (t.length <= 42) return `${t.slice(0, 27)}…`
  return `${t.slice(0, 18)}…${t.slice(-10)}`
}

function initialPosition(i: number): { x: number; y: number } {
  const r = 26 * Math.sqrt(i + 1)
  const a = i * 2.399963 // golden-angle spiral
  return { x: 260 + r * Math.cos(a), y: 240 + r * Math.sin(a) }
}

// ---------------------------------------------------------------------------
// View
// ---------------------------------------------------------------------------

export function GraphView() {
  const router = useRouter()
  const queryClient = useQueryClient()
  const session = useSessionStore((s) => s.session)
  const workspaceId = session?.activeWorkspaceId ?? ''

  const graphQuery = useQuery({
    queryKey: ['graph', workspaceId],
    queryFn: () => api<GraphData>(`/api/graph${workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : ''}`),
  })
  const data = graphQuery.data

  // UI state
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [connectStage, setConnectStage] = useState<null | 'first' | 'second'>(null)
  const [connectFrom, setConnectFrom] = useState<string | null>(null)
  const [typeFilter, setTypeFilter] = useState<Set<NodeType>>(new Set())
  const [originFilter, setOriginFilter] = useState<'all' | EdgeOrigin>('all')
  const [searchQ, setSearchQ] = useState('')
  const [newEdgeIds, setNewEdgeIds] = useState<Set<string>>(new Set())
  const [autoConnecting, setAutoConnecting] = useState(false)
  const [creating, setCreating] = useState(false)

  // Imperative world
  const viewportRef = useRef<HTMLDivElement>(null)
  const worldRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef({ x: 0, y: 0, k: 1 })
  const simRef = useRef({ nodes: new Map<string, SimNode>(), alpha: 0, running: false, raf: 0, onSettle: undefined as (() => void) | undefined })
  const nodeEls = useRef(new Map<string, HTMLButtonElement>())
  const edgeEls = useRef(new Map<string, SVGLineElement>())
  const dataRef = useRef<GraphData | null>(null)
  const focusApplied = useRef<string | null>(null)
  const dragRef = useRef<{
    mode: 'pan' | 'node' | null
    id?: string
    lastX: number
    lastY: number
    startX: number
    startY: number
    startT: number
    moved: boolean
  }>({ mode: null, lastX: 0, lastY: 0, startX: 0, startY: 0, startT: 0, moved: false })

  const selected = data?.nodes.find((n) => n.id === selectedId) ?? null
  const selectedEdges = useMemo(() => {
    if (!data || !selectedId) return []
    return data.edges.filter((e) => e.fromId === selectedId || e.toId === selectedId)
  }, [data, selectedId])

  // ---- rendering helpers ---------------------------------------------------
  // Label visibility follows zoom — declutter when zoomed far out.
  const [showLabels, setShowLabels] = useState(true)
  const selectedIdRef = useRef<string | null>(null)
  selectedIdRef.current = selectedId

  /**
   * Label decluttering — greedy collision pass. Node dots always block; labels
   * are kept in priority order (selected first, then most-connected); a label
   * that would overlap a dot or another kept label — or poke past the canvas
   * edge — is hidden (hover reveals it). Runs after settle and on zoom.
   */
  const declutterTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const declutterLabels = useCallback(() => {
    const vp = viewportRef.current
    const d = dataRef.current
    if (!vp || !d) return
    const vpRect = vp.getBoundingClientRect()
    const degree = new Map<string, number>()
    for (const e of d.edges) {
      degree.set(e.fromId, (degree.get(e.fromId) ?? 0) + 1)
      degree.set(e.toId, (degree.get(e.toId) ?? 0) + 1)
    }
    const entries = [...nodeEls.current.values()]
      .map((el) => ({
        el,
        label: el.querySelector(':scope > span:last-child') as HTMLElement | null,
        deg: degree.get(el.dataset.nodeId ?? '') ?? 0,
        sel: el.dataset.nodeId === selectedIdRef.current,
      }))
      .filter((x) => x.label)
      .sort((a, b) => (b.sel ? 1 : 0) - (a.sel ? 1 : 0) || b.deg - a.deg)
    const blockers: DOMRect[] = entries.map((x) => x.el.getBoundingClientRect())
    for (const x of entries) {
      const r = x.label!.getBoundingClientRect()
      const offscreen = r.left < vpRect.left + 4 || r.right > vpRect.right - 4 || r.top < vpRect.top + 4 || r.bottom > vpRect.bottom - 4
      const clash = blockers.some((o) => !(r.right < o.left || r.left > o.right || r.bottom < o.top || r.top > o.bottom))
      if (offscreen || clash) {
        x.label!.classList.add('graph-label-off')
      } else {
        x.label!.classList.remove('graph-label-off')
        blockers.push(r)
      }
    }
  }, [])

  const scheduleDeclutter = useCallback(() => {
    if (declutterTimer.current) clearTimeout(declutterTimer.current)
    declutterTimer.current = setTimeout(() => declutterLabels(), 240)
  }, [declutterLabels])

  const applyView = useCallback(() => {
    const world = worldRef.current
    if (!world) return
    const v = viewRef.current
    world.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.k})`
    const labelsOn = v.k >= 0.85
    setShowLabels((prev) => (prev === labelsOn ? prev : labelsOn))
    scheduleDeclutter()
  }, [scheduleDeclutter])

  const startSim = useCallback((alpha = 0.55) => {
    const sim = simRef.current
    sim.alpha = Math.max(sim.alpha, alpha)
    if (sim.running) return
    sim.running = true
    const loop = () => {
      const s = simRef.current
      const d = dataRef.current
      if (!d) {
        s.running = false
        return
      }
      // Physics
      if (s.alpha >= 0.02) {
        const nodes = s.nodes
        const ids = [...nodes.keys()]
        for (let i = 0; i < ids.length; i++) {
          const a = nodes.get(ids[i])!
          for (let j = i + 1; j < ids.length; j++) {
            const b = nodes.get(ids[j])!
            let dx = a.x - b.x
            let dy = a.y - b.y
            let d2 = dx * dx + dy * dy
            if (d2 < 1) {
              dx = (Math.random() - 0.5) * 2
              dy = (Math.random() - 0.5) * 2
              d2 = 4
            }
            if (d2 > 640_000) continue // beyond 800px, ignore
            const f = Math.min(REPULSION / d2, 6)
            const dist = Math.sqrt(d2)
            a.vx += (dx / dist) * f
            a.vy += (dy / dist) * f
            b.vx -= (dx / dist) * f
            b.vy -= (dy / dist) * f
          }
        }
        // Springs along edges
        for (const e of d.edges) {
          const a = nodes.get(e.fromId)
          const b = nodes.get(e.toId)
          if (!a || !b) continue
          const rest = e.origin === 'system' ? 130 : 165
          const dx = b.x - a.x
          const dy = b.y - a.y
          const dist = Math.max(1, Math.hypot(dx, dy))
          const f = SPRING_K * (dist - rest)
          const ux = dx / dist
          const uy = dy / dist
          a.vx += ux * f
          a.vy += uy * f
          b.vx -= ux * f
          b.vy -= uy * f
        }
        // Centering + integrate
        for (const n of nodes.values()) {
          n.vx += (340 - n.x) * CENTER_K
          n.vy += (300 - n.y) * CENTER_K
          n.vx *= DAMPING
          n.vy *= DAMPING
          n.x += n.vx
          n.y += n.vy
        }
        s.alpha *= ALPHA_DECAY

        // Apply positions
          for (const [id, el] of nodeEls.current) {
          const p = nodes.get(id)
          if (p) el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`
        }
        for (const e of d.edges) {
          const line = edgeEls.current.get(e.id)
          if (!line) continue
          const p1 = nodes.get(e.fromId)
          const p2 = nodes.get(e.toId)
          if (!p1 || !p2) continue
          line.setAttribute('x1', String(p1.x))
          line.setAttribute('y1', String(p1.y))
          line.setAttribute('x2', String(p2.x))
          line.setAttribute('y2', String(p2.y))
        }
        requestAnimationFrame(loop)
      } else {
        s.running = false
      }
      // Settled — run the pending one-shot (initial fit / focus centering).
      if (s.alpha < 0.02 && s.onSettle) {
        const cb = s.onSettle
        s.onSettle = undefined
        cb()
        declutterLabels()
      }
    }
    requestAnimationFrame(loop)
  }, [declutterLabels])

  /** Visible center — when the details panel is open on lg, the free area
   *  shifts left; centering must account for it or the cluster looks shoved right. */
  const viewCenter = useCallback(() => {
    const vp = viewportRef.current!
    const panelW = window.innerWidth >= 1024 ? 320 : 0
    return { x: (vp.clientWidth - panelW) / 2, y: vp.clientHeight / 2 }
  }, [])

  const fitView = useCallback(() => {
    const vp = viewportRef.current
    const sim = simRef.current
    if (!vp || sim.nodes.size === 0) return
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
    for (const p of sim.nodes.values()) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x)
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y)
    }
    const vw = vp.clientWidth
    const vh = vp.clientHeight
    const padX = Math.min(240, Math.max(120, vw * 0.24))
    const padY = Math.min(200, Math.max(96, vh * 0.2))
    const bw = Math.max(1, maxX - minX)
    const bh = Math.max(1, maxY - minY)
    const k = Math.min(Math.min(vw / (bw + padX), vh / (bh + padY)), 1.25)
    const ck = Math.max(0.32, Math.min(k, 2.4))
    const cx = (minX + maxX) / 2
    const cy = (minY + maxY) / 2
    const c = viewCenter()
    viewRef.current = { x: c.x - cx * ck, y: c.y - cy * ck, k: ck }
    applyView()
  }, [applyView, viewCenter])

  const centerOn = useCallback((id: string) => {
    const vp = viewportRef.current
    const p = simRef.current.nodes.get(id)
    if (!vp || !p) return
    const v = viewRef.current
    const c = viewCenter()
    v.x = c.x - p.x * v.k
    v.y = c.y - p.y * v.k
    applyView()
  }, [applyView, viewCenter])

  // (Re)build the simulation when data changes — preserving known positions.
  useEffect(() => {
    if (!data) return
    dataRef.current = data
    const sim = simRef.current
    let i = 0
    for (const n of data.nodes) {
      if (!sim.nodes.has(n.id)) {
        const p = initialPosition(i)
        sim.nodes.set(n.id, { x: p.x, y: p.y, vx: 0, vy: 0 })
      }
      i++
    }
    for (const id of [...sim.nodes.keys()]) {
      if (!data.nodes.some((n) => n.id === id)) sim.nodes.delete(id)
    }
    for (const id of [...nodeEls.current.keys()]) {
      if (!data.nodes.some((n) => n.id === id)) nodeEls.current.delete(id)
    }
    startSim(0.8)
    // Fit once the layout has settled (physics runs after initial spiral positions).
    if (focusApplied.current === null && data.nodes.length > 0) {
      focusApplied.current = 'init'
      const apply = () => fitView()
      if (simRef.current.alpha < 0.02) apply()
      else simRef.current.onSettle = apply
    }
  }, [data, startSim, fitView])

  // Focus param (?focus=id) — select + center once data is ready.
  useEffect(() => {
    if (!data) return
    const focus = router.query.get('focus')
    if (!focus || focusApplied.current === focus) return
    if (!data.nodes.some((n) => n.id === focus)) return
    focusApplied.current = focus
    setSelectedId(focus)
    const apply = () => {
      fitView()
      centerOn(focus)
      declutterLabels()
    }
    if (simRef.current.alpha < 0.02) apply()
    else simRef.current.onSettle = apply
  }, [router.query, data, centerOn, fitView, declutterLabels])

  // Re-declutter when the selection changes (priority shifts to the new node).
  useEffect(() => {
    scheduleDeclutter()
  }, [selectedId, scheduleDeclutter])

  // ---- interactions ---------------------------------------------------------
  const handleNodeClick = useCallback(async (id: string) => {
    if (connectStage === 'first') {
      // Don't open the panel mid-connect — it would cover the second pick.
      setConnectFrom(id)
      setConnectStage('second')
      return
    }
    if (connectStage === 'second') {
      if (!connectFrom || id === connectFrom) {
        setConnectFrom(null)
        setConnectStage('first')
        return
      }
      const a = connectFrom
      const b = id
      setCreating(true)
      try {
        const res = await api<{ edge: { id: string }; existing: boolean; from: { title: string }; to: { title: string } }>(
          '/api/graph',
          jsonBody({ fromId: a, toId: b, workspaceId: workspaceId || undefined })
        )
        setNewEdgeIds((prev) => new Set([...prev, res.edge.id]))
        toast.success(res.existing ? 'Already connected' : `Connected “${res.from.title}” and “${res.to.title}”`)
        setConnectStage(null)
        setConnectFrom(null)
        await queryClient.invalidateQueries({ queryKey: ['graph'] })
        await queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Could not create the connection')
      } finally {
        setCreating(false)
      }
      return
    }
    setSelectedId(id)
    centerOn(id)
  }, [connectFrom, connectStage, centerOn, queryClient, workspaceId])

  // Pointer + wheel wiring
  useEffect(() => {
    const vp = viewportRef.current
    if (!vp) return

    const rect = () => vp.getBoundingClientRect()

    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest('[data-ui]')) return // overlay scrolls natively
      e.preventDefault()
      const v = viewRef.current
      const r = rect()
      const px = e.clientX - r.left
      const py = e.clientY - r.top
      const k2 = Math.max(0.3, Math.min(2.6, v.k * Math.exp(-e.deltaY * 0.0011)))
      v.x = px - (px - v.x) * (k2 / v.k)
      v.y = py - (py - v.y) * (k2 / v.k)
      v.k = k2
      applyView()
    }

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return
      const target = e.target as HTMLElement
      if (target.closest('[data-ui]')) return // overlay UI (panel, zoom, banner) — native clicks
      const nodeEl = target.closest('[data-node-id]') as HTMLButtonElement | null
      const drag = dragRef.current
      drag.mode = nodeEl ? 'node' : 'pan'
      drag.id = nodeEl?.dataset.nodeId
      drag.lastX = e.clientX
      drag.lastY = e.clientY
      drag.startX = e.clientX
      drag.startY = e.clientY
      drag.startT = Date.now()
      drag.moved = false
      vp.setPointerCapture(e.pointerId)
      if (nodeEl) startSim(0.4)
    }

    const onMove = (e: PointerEvent) => {
      const drag = dragRef.current
      if (!drag.mode) return
      const dx = e.clientX - drag.lastX
      const dy = e.clientY - drag.lastY
      if (Math.abs(e.clientX - drag.startX) + Math.abs(e.clientY - drag.startY) > 7) drag.moved = true
      if (drag.mode === 'pan') {
        viewRef.current.x += dx
        viewRef.current.y += dy
        applyView()
      } else if (drag.mode === 'node' && drag.id) {
        const v = viewRef.current
        const r = rect()
        const wx = (e.clientX - r.left - v.x) / v.k
        const wy = (e.clientY - r.top - v.y) / v.k
        const p = simRef.current.nodes.get(drag.id)
        if (p) {
          p.x = wx
          p.y = wy
          p.vx = 0
          p.vy = 0
        }
      }
      drag.lastX = e.clientX
      drag.lastY = e.clientY
    }

    const onUp = (e: PointerEvent) => {
      const drag = dragRef.current
      if (!drag.mode) return
      const quick = Date.now() - drag.startT < 500
      if (drag.mode === 'node' && drag.id && !drag.moved && quick) {
        void handleNodeClick(drag.id)
      } else if (drag.mode === 'pan' && !drag.moved && quick) {
        if (connectStage) {
          setConnectStage(null)
          setConnectFrom(null)
        } else {
          setSelectedId(null)
        }
      }
      drag.mode = null
      drag.id = undefined
      try { vp.releasePointerCapture(e.pointerId) } catch { /* fine */ }
    }

    vp.addEventListener('wheel', onWheel, { passive: false })
    vp.addEventListener('pointerdown', onDown)
    vp.addEventListener('pointermove', onMove)
    vp.addEventListener('pointerup', onUp)
    vp.addEventListener('pointercancel', onUp)
    return () => {
      vp.removeEventListener('wheel', onWheel)
      vp.removeEventListener('pointerdown', onDown)
      vp.removeEventListener('pointermove', onMove)
      vp.removeEventListener('pointerup', onUp)
      vp.removeEventListener('pointercancel', onUp)
    }
  }, [applyView, connectStage, handleNodeClick, startSim])

  // Esc exits connect mode / clears selection.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setConnectStage(null)
        setConnectFrom(null)
        setSelectedId(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // ---- actions ---------------------------------------------------------------
  const autoConnect = useCallback(async () => {
    if (autoConnecting) return
    setAutoConnecting(true)
    try {
      const res = await api<{ created: { id: string }[]; considered: number; skipped: string | null }>(
        '/api/graph/auto-connect',
        jsonBody({ workspaceId: workspaceId || undefined })
      )
      if (res.created.length > 0) {
        setNewEdgeIds((prev) => new Set([...prev, ...res.created.map((c) => c.id)]))
        toast.success(`Noema AI made ${res.created.length} new connection${res.created.length === 1 ? '' : 's'}`)
        await queryClient.invalidateQueries({ queryKey: ['graph'] })
        await queryClient.invalidateQueries({ queryKey: ['dashboard'] })
      } else if (res.skipped) {
        toast.error('The AI connection engine is unavailable right now. Try again in a moment.')
      } else {
        toast.info('Noema AI found no new connections worth making.')
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Auto-connect failed')
    } finally {
      setAutoConnecting(false)
    }
  }, [autoConnecting, queryClient, workspaceId])

  const removeEdge = useCallback(async (edgeId: string) => {
    try {
      await api(`/api/graph/${edgeId}${workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : ''}`, { method: 'DELETE' })
      toast.success('Connection removed')
      await queryClient.invalidateQueries({ queryKey: ['graph'] })
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not remove the connection')
    }
  }, [queryClient, workspaceId])

  const submitSearch = useCallback(() => {
    const q = searchQ.trim().toLowerCase()
    if (!q || !data) return
    const hit = data.nodes.find((n) => n.title.toLowerCase().includes(q))
    if (!hit) {
      toast.info(`Nothing matches “${searchQ.trim()}” in this graph.`)
      return
    }
    setSelectedId(hit.id)
    centerOn(hit.id)
  }, [centerOn, data, searchQ])

  // ---- derived -----------------------------------------------------------------
  const visibleNodes = useMemo(() => {
    if (!data) return []
    if (typeFilter.size === 0) return data.nodes
    return data.nodes.filter((n) => typeFilter.has(n.type))
  }, [data, typeFilter])

  const visibleNodeIds = useMemo(() => new Set(visibleNodes.map((n) => n.id)), [visibleNodes])

  const visibleEdges = useMemo(() => {
    if (!data) return []
    return data.edges.filter((e) => {
      if (originFilter !== 'all' && e.origin !== originFilter) return false
      return visibleNodeIds.has(e.fromId) && visibleNodeIds.has(e.toId)
    })
  }, [data, originFilter, visibleNodeIds])

  const isLoading = graphQuery.isLoading || !data

  // ---------------------------------------------------------------------------
  return (
    <div className="space-y-5">
      <PageHeader
        className="mb-0"
        eyebrow="Knowledge"
        title="Graph"
        description="Everything you know, connected — Noema AI wires it as you work."
        actions={
          !isLoading && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setConnectStage('first')
                  setConnectFrom(null)
                  setSelectedId(null)
                }}
                className={cn(
                  'noema-press gap-1.5',
                  connectStage && 'border-brand-deep/40 bg-brand-soft/70 text-brand-text hover:bg-brand-soft'
                )}
                aria-pressed={Boolean(connectStage)}
              >
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                Connect
              </Button>
              <Button
                size="sm"
                className="btn-3d noema-press noema-ripple gap-1.5"
                onClick={() => void autoConnect()}
                disabled={autoConnecting || isLoading || data.stats.nodes < 2}
              >
                {autoConnecting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Auto-connect
              </Button>
            </>
          )
        }
      />

      {/* Stats */}
      {!isLoading && (
        <Reveal delay={0.05} y={12}>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile
              label="Nodes"
              icon={<Network className="h-4 w-4" aria-hidden="true" />}
              value={<AnimatedNumber value={data.stats.nodes} />}
              hint="Notes, projects & documents"
            />
            <StatTile
              label="Connections"
              icon={<Link2 className="h-4 w-4" aria-hidden="true" />}
              value={<AnimatedNumber value={data.stats.edges} />}
              hint="Links across the graph"
            />
            <StatTile
              label="By Noema AI"
              icon={<Sparkles className="h-4 w-4" aria-hidden="true" />}
              value={<AnimatedNumber value={data.stats.ai} />}
              hint="Discovered automatically"
            />
            <StatTile
              label="Unconnected"
              icon={<Unlink className="h-4 w-4" aria-hidden="true" />}
              value={<AnimatedNumber value={data.stats.orphans} />}
              hint="Waiting to be linked"
            />
          </div>
        </Reveal>
      )}

      {graphQuery.isError && (
        <ErrorNote
          message={graphQuery.error instanceof Error ? graphQuery.error.message : 'Could not load the graph'}
          onRetry={() => void graphQuery.refetch()}
        />
      )}

      {/* Toolbar */}
      <div className="noema-panel flex flex-col gap-3 p-3 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by type">
          <button
            type="button"
            onClick={() => setTypeFilter(new Set())}
            className={cn(
              'noema-press rounded-full border px-3 py-1 text-xs font-medium transition-colors',
              typeFilter.size === 0
                ? 'border-brand-deep/40 bg-brand-soft/70 text-brand-text'
                : 'border-border bg-card text-muted-foreground hover:border-input hover:text-foreground'
            )}
          >
            All
          </button>
          {(Object.keys(TYPE_META) as NodeType[]).map((t) => {
            const on = typeFilter.has(t)
            return (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter((prev) => {
                  const next = new Set(prev)
                  if (next.has(t)) next.delete(t)
                  else next.add(t)
                  return next
                })}
                className={cn(
                  'noema-press inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                  on
                    ? 'border-brand-deep/40 bg-brand-soft/70 text-brand-text'
                    : 'border-border bg-card text-muted-foreground hover:border-input hover:text-foreground'
                )}
                aria-pressed={on}
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: TYPE_META[t].fill }} aria-hidden="true" />
                {TYPE_META[t].plural}
                {!isLoading && <span className="tabular-nums opacity-70">{data.stats.byType[t]}</span>}
              </button>
            )
          })}
        </div>
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter connections by origin">
          {(['all', 'ai', 'user', 'system'] as const).map((o) => {
            const on = originFilter === o
            return (
              <button
                key={o}
                type="button"
                onClick={() => setOriginFilter(o)}
                className={cn(
                  'noema-press rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                  on ? 'border-foreground/25 bg-accent text-foreground' : 'border-border bg-card text-muted-foreground hover:text-foreground'
                )}
              >
                {o === 'all' ? 'All links' : ORIGIN_META[o].label}
              </button>
            )
          })}
        </div>
        <form
          className="relative ml-auto w-full lg:w-56"
          onSubmit={(e) => {
            e.preventDefault()
            submitSearch()
          }}
        >
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Find a node…"
            aria-label="Find a node in the graph"
            className="noema-field h-8 rounded-lg bg-card pl-8 text-sm"
          />
        </form>
      </div>

      {/* Canvas */}
      <div
        ref={viewportRef}
        className={cn(
          'noema-panel noema-topline relative h-[calc(100dvh-10rem)] min-h-[540px] touch-none select-none overflow-hidden rounded-2xl noema-shadow-panel',
          connectStage && 'ring-2 ring-brand-deep/40'
        )}
        style={{ cursor: connectStage ? 'crosshair' : 'default' }}
        role="application"
        aria-label="Knowledge graph canvas — drag nodes, pan and zoom"
      >
        {/* Backdrop — a faint drafting grid and a breath of gold */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 noema-grid opacity-40" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_50%_at_50%_42%,color-mix(in_srgb,var(--brand)_5%,transparent),transparent_72%)]"
        />

        {/* World */}
        <div ref={worldRef} className="absolute left-0 top-0" style={{ transformOrigin: '0 0' }}>
          <svg className="absolute left-0 top-0 overflow-visible" width="2" height="2" aria-hidden="true">
            <defs>
              <linearGradient id="noema-graph-ai-edge" gradientUnits="userSpaceOnUse" x1="40" y1="0" x2="640" y2="600">
                <stop offset="0" stopColor="#FFD23F" />
                <stop offset="1" stopColor="#B8860B" />
              </linearGradient>
            </defs>
            {visibleEdges.map((e) => {
              const isNew = newEdgeIds.has(e.id)
              const touches = selectedId && (e.fromId === selectedId || e.toId === selectedId)
              const dimmed = selectedId && !touches
              return (
                <line
                  key={e.id}
                  ref={(el) => {
                    if (el) edgeEls.current.set(e.id, el)
                    else edgeEls.current.delete(e.id)
                  }}
                  data-edge-id={e.id}
                  stroke={
                    e.origin === 'ai' ? 'url(#noema-graph-ai-edge)'
                    : e.origin === 'user' ? 'var(--foreground)'
                    : 'var(--border)'
                  }
                  strokeWidth={e.origin === 'system' ? 1.2 : e.origin === 'user' ? 1.8 : 1.7}
                  strokeDasharray={e.origin === 'ai' ? '4 5' : undefined}
                  strokeLinecap="round"
                  className={cn(isNew && e.origin === 'ai' && 'noema-flow')}
                  opacity={dimmed ? 0.1 : touches ? 0.9 : e.origin === 'system' ? 0.9 : e.origin === 'ai' ? 0.6 : 0.45}
                />
              )
            })}
          </svg>
          {visibleNodes.map((n) => {
            const meta = TYPE_META[n.type]
            const Icon = meta.icon
            const isSelected = n.id === selectedId
            const isPickSource = connectStage === 'second' && n.id === connectFrom
            return (
              <button
                key={n.id}
                type="button"
                data-node-id={n.id}
                ref={(el) => {
                  if (el) nodeEls.current.set(n.id, el)
                  else nodeEls.current.delete(n.id)
                }}
                aria-label={`${meta.label}: ${n.title}`}
                aria-pressed={isSelected}
                className={cn(
                  'group absolute left-0 top-0 z-10 flex cursor-grab items-center justify-center border-2 border-card shadow-[var(--shadow-soft)] transition-[scale] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-deep focus-visible:ring-offset-2 focus-visible:ring-offset-card active:cursor-grabbing',
                  n.type === 'project' ? 'h-12 w-12 rounded-[14px]' : 'h-11 w-11 rounded-full',
                  isSelected || isPickSource
                    ? 'scale-110 ring-2 ring-brand drop-shadow-[0_0_6px_var(--brand)]'
                    : n.aiCreated
                      ? 'drop-shadow-[0_0_4px_color-mix(in_srgb,var(--brand)_50%,transparent)] hover:scale-105'
                      : 'hover:scale-105'
                )}
                style={{ backgroundColor: n.color ?? meta.fill }}
              >
                <Icon className="h-4 w-4 text-white" aria-hidden="true" />
                {n.aiCreated && (
                  <span
                    className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border border-card bg-brand"
                    title="Created by Noema AI"
                    aria-hidden="true"
                  />
                )}
                <span
                  className={cn(
                    'absolute left-1/2 top-full mt-1.5 -translate-x-1/2 whitespace-nowrap rounded-md border border-border/60 bg-card/95 px-1.5 py-0.5 text-[11px] font-medium text-foreground/90 shadow-[var(--shadow-soft)] transition-opacity duration-150',
                    showLabels || isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                  )}
                >
                  {shortLabel(n.title)}
                </span>
              </button>
            )
          })}
        </div>

        {/* Loading veil — a live gold ring orbits the mark while the graph loads */}
        {graphQuery.isLoading && (
          <div data-ui className="absolute inset-0 z-20 flex items-center justify-center bg-card/60 backdrop-blur-[2px]">
            <span
              className="noema-ring-live flex h-12 w-12 items-center justify-center rounded-2xl border border-border/60 bg-card noema-shadow-soft"
              aria-hidden="true"
            >
              <Loader2 className="h-5 w-5 animate-spin text-brand-text" aria-hidden="true" />
            </span>
            <span className="sr-only">Loading the graph…</span>
          </div>
        )}

        {/* Empty state */}
        {!isLoading && data.stats.nodes === 0 && (
          <div data-ui className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-card/70 p-6 text-center backdrop-blur-[2px]">
            <span
              className="flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-card noema-shadow-soft"
              aria-hidden="true"
            >
              <Network className="h-5 w-5 text-muted-foreground" />
            </span>
            <div>
              <p className="text-sm font-semibold text-foreground">The graph starts with your first note</p>
              <p className="mx-auto mt-1 max-w-[42ch] text-xs leading-relaxed text-muted-foreground">
                Capture anything — Noema AI connects it to the rest automatically. You can also link things by hand anytime.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button size="sm" className="btn-3d noema-press noema-ripple" onClick={() => router.go('/app')}>Create with Noema AI</Button>
              <Button size="sm" variant="outline" className="noema-press" onClick={() => router.go('/app/knowledge/new')}>Add knowledge</Button>
            </div>
          </div>
        )}

        {/* Connect-mode banner */}
        {connectStage && data && data.stats.nodes > 0 && (
          <div data-ui className="noema-rise absolute left-1/2 top-3 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-brand-deep/30 bg-card px-4 py-2 text-xs font-medium noema-shadow-pop">
            <Sparkles className="h-3.5 w-3.5 text-brand-text" aria-hidden="true" />
            {connectStage === 'first'
              ? 'Pick the first item to connect'
              : `Now pick the second — connecting from “${data.nodes.find((n) => n.id === connectFrom)?.title ?? '…'}”`}
            <button
              type="button"
              onClick={() => {
                setConnectStage(null)
                setConnectFrom(null)
              }}
              className="noema-press ml-1 flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-accent"
              aria-label="Cancel connecting"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {creating && (
          <div data-ui className="absolute bottom-16 right-3 z-20 flex items-center gap-2 rounded-full border border-brand-deep/30 bg-card px-3 py-1.5 text-xs font-medium noema-shadow-pop">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-text" aria-hidden="true" />
            Creating connection…
          </div>
        )}

        {/* Legend */}
        <div className="pointer-events-none absolute bottom-3 left-3 z-10 hidden max-w-[70%] flex-wrap items-center gap-1.5 sm:flex" aria-hidden="true">
          <span className="noema-chip"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--primary)' }} />Notes</span>
          <span className="noema-chip"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: '#B8860B' }} />Projects</span>
          <span className="noema-chip"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: '#C2410C' }} />Documents</span>
          <span className="noema-chip" data-tone="brand">
            <svg width="16" height="6"><line x1="0" y1="3" x2="16" y2="3" stroke="#B8860B" strokeWidth="1.6" strokeDasharray="4 4" /></svg>
            Noema AI
          </span>
          <span className="noema-chip">
            <svg width="16" height="6"><line x1="0" y1="3" x2="16" y2="3" stroke="var(--foreground)" strokeWidth="1.8" /></svg>
            You
          </span>
          <span className="noema-chip">
            <svg width="16" height="6"><line x1="0" y1="3" x2="16" y2="3" stroke="var(--border)" strokeWidth="1.2" /></svg>
            Structure
          </span>
        </div>

        {/* Zoom controls — quiet ink tooltips on hover */}
        <div data-ui className="absolute bottom-3 right-3 z-10 flex flex-col gap-1 rounded-xl border border-border/60 bg-card/85 p-1 noema-shadow-pop backdrop-blur">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" className="noema-press h-8 w-8 rounded-lg hover:bg-accent" aria-label="Zoom in" onClick={() => {
                const vp = viewportRef.current
                if (!vp) return
                const v = viewRef.current
                const k2 = Math.min(2.6, v.k * 1.25)
                v.x = vp.clientWidth / 2 - (vp.clientWidth / 2 - v.x) * (k2 / v.k)
                v.y = vp.clientHeight / 2 - (vp.clientHeight / 2 - v.y) * (k2 / v.k)
                v.k = k2
                applyView()
              }}>
                <ZoomIn className="h-4 w-4" aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="left" sideOffset={6}>Zoom in</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" className="noema-press h-8 w-8 rounded-lg hover:bg-accent" aria-label="Zoom out" onClick={() => {
                const vp = viewportRef.current
                if (!vp) return
                const v = viewRef.current
                const k2 = Math.max(0.3, v.k * 0.8)
                v.x = vp.clientWidth / 2 - (vp.clientWidth / 2 - v.x) * (k2 / v.k)
                v.y = vp.clientHeight / 2 - (vp.clientHeight / 2 - v.y) * (k2 / v.k)
                v.k = k2
                applyView()
              }}>
                <ZoomOut className="h-4 w-4" aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="left" sideOffset={6}>Zoom out</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" className="noema-press h-8 w-8 rounded-lg hover:bg-accent" aria-label="Fit graph to view" onClick={fitView}>
                <Maximize2 className="h-4 w-4" aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="left" sideOffset={6}>Fit to view</TooltipContent>
          </Tooltip>
        </div>

        {/* Selected node panel */}
        {selected && (
          <aside
            data-ui
            className="noema-rise noema-topline noema-shadow-pop absolute inset-x-3 bottom-3 z-30 max-h-[58%] overflow-y-auto rounded-2xl border bg-card p-4 noema-scroll lg:inset-y-3 lg:left-auto lg:right-3 lg:max-h-none lg:w-80"
            aria-label={`${TYPE_META[selected.type].label} details`}
          >
            <div className="flex items-start gap-3">
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white"
                style={{ backgroundColor: selected.color ?? TYPE_META[selected.type].fill }}
              >
                {(() => {
                  const Icon = TYPE_META[selected.type].icon
                  return <Icon className="h-4 w-4" aria-hidden="true" />
                })()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{selected.title}</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  {TYPE_META[selected.type].label}
                  {selected.aiCreated && (
                    <span className="noema-chip" data-tone="brand">
                      <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                      Made by Noema AI
                    </span>
                  )}
                  {selected.tags.length > 0 && <span className="truncate">· {selected.tags.slice(0, 3).join(' · ')}</span>}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="noema-press flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                aria-label="Close details"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {selected.summary && (
              <p className="mt-3 line-clamp-4 text-[13px] leading-relaxed text-muted-foreground">{selected.summary}</p>
            )}

            <div className="mt-3 flex flex-wrap gap-1.5">
              <Button size="sm" variant="outline" className="noema-press h-7 gap-1.5 px-2.5 text-xs" onClick={() => router.go(TYPE_META[selected.type].path(selected.id))}>
                Open
              </Button>
              <Button size="sm" variant="outline" className="noema-press h-7 gap-1.5 px-2.5 text-xs" onClick={() => {
                setSelectedId(null)
                setConnectFrom(selected.id)
                setConnectStage('second')
              }}>
                <Link2 className="h-3 w-3" aria-hidden="true" />
                Connect from here
              </Button>
              <Button size="sm" variant="ghost" className="noema-press h-7 gap-1.5 px-2.5 text-xs" onClick={() => router.go(`/app/ask?item=${selected.id}`)}>
                <MessageSquareText className="h-3 w-3" aria-hidden="true" />
                Ask about this
              </Button>
            </div>

            <div className="mt-4">
              <p className="noema-label mb-2">Connections ({selectedEdges.length})</p>
              {selectedEdges.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Nothing yet — use Connect, or let Auto-connect find the links.
                </p>
              ) : (
                <ul className="space-y-1">
                  {selectedEdges.map((e) => {
                    const otherId = e.fromId === selected.id ? e.toId : e.fromId
                    const other = data?.nodes.find((n) => n.id === otherId)
                    const otherMeta = other ? TYPE_META[other.type] : null
                    return (
                      <li key={e.id} className="group flex items-start gap-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-accent/50">
                        <span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: other ? (other.color ?? TYPE_META[other.type].fill) : 'var(--border)' }} aria-hidden="true" />
                        <span className="min-w-0 flex-1">
                          <button
                            type="button"
                            className="block max-w-full truncate text-left text-[13px] font-medium hover:underline"
                            onClick={() => {
                              setSelectedId(otherId)
                              centerOn(otherId)
                            }}
                          >
                            {other?.title ?? 'Removed item'}
                          </button>
                          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                            <span className="noema-chip">{KIND_LABEL[e.kind]}</span>
                            <span>{ORIGIN_META[e.origin].label}</span>
                            {otherMeta && <span className="opacity-70">{otherMeta.label}</span>}
                          </span>
                          {e.reason && <span className="mt-0.5 block text-[11px] italic text-muted-foreground">{e.reason}</span>}
                        </span>
                        {e.origin !== 'system' && (
                          <button
                            type="button"
                            onClick={() => void removeEdge(e.id)}
                            className="noema-press flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:bg-destructive/10 hover:text-destructive focus-visible:opacity-100 group-hover:opacity-100"
                            aria-label={`Remove connection to ${other?.title ?? 'item'}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
              <p className="mt-2 text-[11px] text-muted-foreground">
                <Sparkles className="mr-1 inline h-3 w-3 align-[-2px] text-brand-text" aria-hidden="true" />
                Noema AI connects new items automatically as they&apos;re processed.
              </p>
            </div>
          </aside>
        )}
      </div>

      {/* AI note */}
      <p className="flex items-center gap-2 px-1 text-xs text-muted-foreground">
        <NoemaAiMark size={16} />
        Noema AI runs a connection pass whenever something new is processed. Manual links stay put — AI never removes them.
      </p>
    </div>
  )
}
