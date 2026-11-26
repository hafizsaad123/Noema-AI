// NOEMA knowledge graph — cross-entity connection engine.
//
// The graph joins notes, projects and documents into one living map of what
// the workspace knows. Connections come from three origins:
//   system — "part of" edges derived from project membership (never stored)
//   ai     — Noema AI discovers semantic connections automatically
//   user   — a person connects two things explicitly
// This module is deliberately dependency-light (db + ai only) so both the
// ingest pipeline and the API routes can call it without cycles.
import { db } from '@/lib/db'
import { chatJSON, recordUsage } from './ai'
import { safeJSON } from './retrieval'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type NodeType = 'note' | 'project' | 'document'
export type EdgeOrigin = 'system' | 'ai' | 'user'

export interface GraphNode {
  id: string
  type: NodeType
  title: string
  summary: string | null
  color: string | null
  status: string
  projectId: string | null
  aiCreated: boolean
  tags: string[]
  createdAt: Date
  updatedAt: Date
}

export interface GraphEdgeData {
  id: string
  fromId: string
  toId: string
  fromType: NodeType
  toType: NodeType
  kind: 'related' | 'similar' | 'supports' | 'part-of' | 'contradicts'
  origin: EdgeOrigin
  reason: string | null
  confidence: number
  createdAt: Date | null
}

export interface GraphData {
  nodes: GraphNode[]
  edges: GraphEdgeData[]
  stats: {
    nodes: number
    edges: number
    ai: number
    user: number
    system: number
    orphans: number
    byType: Record<NodeType, number>
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Titles + types for activity summaries and command payloads. */
export async function nodeTitles(
  workspaceId: string,
  ids: string[]
): Promise<Map<string, { type: NodeType; title: string }>> {
  const unique = [...new Set(ids)]
  const out = new Map<string, { type: NodeType; title: string }>()
  if (unique.length === 0) return out
  const [items, projects, documents] = await Promise.all([
    db.knowledgeItem.findMany({ where: { workspaceId, id: { in: unique } }, select: { id: true, title: true } }),
    db.project.findMany({ where: { workspaceId, id: { in: unique } }, select: { id: true, name: true } }),
    db.document.findMany({ where: { workspaceId, id: { in: unique } }, select: { id: true, title: true } }),
  ])
  for (const i of items) out.set(i.id, { type: 'note', title: i.title })
  for (const p of projects) out.set(p.id, { type: 'project', title: p.name })
  for (const d of documents) out.set(d.id, { type: 'document', title: d.title })
  return out
}

/** Canonical pair ordering so [from,to] is stable regardless of direction. */
export function canonicalPair(aId: string, bId: string): { fromId: string; toId: string } {
  return aId <= bId ? { fromId: aId, toId: bId } : { fromId: bId, toId: aId }
}

const EDGE_KINDS = new Set(['related', 'similar', 'supports', 'contradicts'])

function normalizeKind(kind: unknown): 'related' | 'similar' | 'supports' | 'contradicts' {
  return typeof kind === 'string' && EDGE_KINDS.has(kind)
    ? (kind as 'related' | 'similar' | 'supports' | 'contradicts')
    : 'related'
}

// ---------------------------------------------------------------------------
// Graph read model
// ---------------------------------------------------------------------------

/** Nodes + edges + stats for a workspace. System edges are derived here. */
export async function getGraphData(workspaceId: string): Promise<GraphData> {
  const [items, projects, documents, stored] = await Promise.all([
    db.knowledgeItem.findMany({
      where: { workspaceId, deletedAt: null, archivedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: {
        id: true, title: true, summary: true, projectId: true, sourceType: true,
        status: true, tags: true, createdAt: true, updatedAt: true,
      },
    }),
    db.project.findMany({
      where: { workspaceId },
      orderBy: { updatedAt: 'desc' },
      select: { id: true, name: true, description: true, color: true, status: true, createdAt: true, updatedAt: true },
    }),
    db.document.findMany({
      where: { workspaceId, deletedAt: null },
      orderBy: { updatedAt: 'desc' },
      take: 100,
      select: { id: true, title: true, docType: true, source: true, projectId: true, createdAt: true, updatedAt: true },
    }),
    db.graphEdge.findMany({ where: { workspaceId, dismissedAt: null } }),
  ])

  const nodes: GraphNode[] = [
    ...items.map((i) => ({
      id: i.id,
      type: 'note' as const,
      title: i.title,
      summary: i.summary,
      color: null,
      status: i.status,
      projectId: i.projectId,
      aiCreated: i.sourceType === 'agent',
      tags: safeJSON<string[]>(i.tags) ?? [],
      createdAt: i.createdAt,
      updatedAt: i.updatedAt,
    })),
    ...projects.map((p) => ({
      id: p.id,
      type: 'project' as const,
      title: p.name,
      summary: p.description,
      color: p.color,
      status: p.status,
      projectId: null,
      aiCreated: false,
      tags: [],
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    })),
    ...documents.map((d) => ({
      id: d.id,
      type: 'document' as const,
      title: d.title,
      summary: null,
      color: null,
      status: 'ready',
      projectId: d.projectId,
      aiCreated: d.source === 'agent',
      tags: [],
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
    })),
  ]

  const nodeById = new Map(nodes.map((n) => [n.id, n]))
  const typeOf = (id: string): NodeType | null => nodeById.get(id)?.type ?? null

  const edges: GraphEdgeData[] = stored
    .map((e): GraphEdgeData | null => {
      const fromType = typeOf(e.fromId)
      const toType = typeOf(e.toId)
      if (!fromType || !toType) return null
      return {
        id: e.id,
        fromId: e.fromId,
        toId: e.toId,
        fromType,
        toType,
        kind: normalizeKind(e.kind),
        origin: (e.origin === 'user' ? 'user' : 'ai') as EdgeOrigin,
        reason: e.reason,
        confidence: e.confidence,
        createdAt: e.createdAt,
      } satisfies GraphEdgeData
    })
    .filter((e): e is GraphEdgeData => e !== null)

  // Derived "part of" system edges — never stored, always truthful.
  const existingPairs = new Set(stored.map((e) => `${e.fromId}|${e.toId}`))
  const seenSystem = new Set<string>()
  for (const n of nodes) {
    if (!n.projectId) continue
    const project = nodeById.get(n.projectId)
    if (!project || project.type !== 'project') continue
    const { fromId, toId } = canonicalPair(n.id, n.projectId)
    const key = `${fromId}|${toId}`
    if (existingPairs.has(key) || seenSystem.has(key)) continue
    seenSystem.add(key)
    edges.push({
      id: `sys:${fromId}:${toId}`,
      fromId,
      toId,
      fromType: (typeOf(fromId) ?? 'note') as NodeType,
      toType: (typeOf(toId) ?? 'note') as NodeType,
      kind: 'part-of',
      origin: 'system',
      reason: `Part of ${project.title}`,
      confidence: 1,
      createdAt: null,
    })
  }

  // Stats + orphans.
  const degree = new Map<string, number>()
  for (const e of edges) {
    degree.set(e.fromId, (degree.get(e.fromId) ?? 0) + 1)
    degree.set(e.toId, (degree.get(e.toId) ?? 0) + 1)
  }
  const orphans = nodes.filter((n) => !degree.has(n.id)).length
  const byType: Record<NodeType, number> = {
    note: nodes.filter((n) => n.type === 'note').length,
    project: nodes.filter((n) => n.type === 'project').length,
    document: nodes.filter((n) => n.type === 'document').length,
  }

  return {
    nodes,
    edges,
    stats: {
      nodes: nodes.length,
      edges: edges.length,
      ai: edges.filter((e) => e.origin === 'ai').length,
      user: edges.filter((e) => e.origin === 'user').length,
      system: edges.filter((e) => e.origin === 'system').length,
      orphans,
      byType,
    },
  }
}

// ---------------------------------------------------------------------------
// AI connection engine
// ---------------------------------------------------------------------------

export interface SuggestedConnection {
  otherId: string
  kind: 'related' | 'similar' | 'supports' | 'contradicts'
  reason: string
  confidence: number
}

export interface SuggestResult {
  created: GraphEdgeData[]
  considered: number
  skipped?: string
}

interface Candidate {
  id: string
  type: NodeType
  title: string
  about: string
}

async function gatherCandidates(workspaceId: string, limit: number): Promise<Candidate[]> {
  const [items, projects, documents] = await Promise.all([
    db.knowledgeItem.findMany({
      where: { workspaceId, deletedAt: null, archivedAt: null },
      orderBy: { createdAt: 'desc' },
      take: Math.min(limit, 45),
      select: { id: true, title: true, summary: true, tags: true, topics: true, sourceType: true },
    }),
    db.project.findMany({
      where: { workspaceId },
      orderBy: { updatedAt: 'desc' },
      take: 15,
      select: { id: true, name: true, description: true },
    }),
    db.document.findMany({
      where: { workspaceId, deletedAt: null },
      orderBy: { updatedAt: 'desc' },
      take: 12,
      select: { id: true, title: true, docType: true },
    }),
  ])
  const out: Candidate[] = []
  for (const i of items) {
    const tags = [...(safeJSON<string[]>(i.tags) ?? []), ...(safeJSON<string[]>(i.topics) ?? [])]
    out.push({
      id: i.id,
      type: 'note',
      title: i.title,
      about: [i.summary ?? '', tags.slice(0, 4).join(', ')].filter(Boolean).join(' · ').slice(0, 150),
    })
  }
  for (const p of projects) out.push({ id: p.id, type: 'project', title: p.name, about: (p.description ?? '').slice(0, 150) })
  for (const d of documents) out.push({ id: d.id, type: 'document', title: d.title, about: `${d.docType} document` })
  return out.slice(0, limit)
}

function candidateLine(c: Candidate): string {
  return `${c.type} | ${c.id} | ${c.title}${c.about ? ` — ${c.about}` : ''}`
}

/**
 * Noema AI connection pass.
 *  - focusId mode: connect one node against the rest of the workspace (used
 *    right after AI creates something, and at the end of ingestion).
 *  - global mode: find the most valuable missing cross-connections (used by
 *    the "Auto-connect" action in the graph view).
 * Existing pairs — including previously dismissed ones — are never re-created.
 */
export async function suggestConnections(
  workspaceId: string,
  opts: { focusId?: string; maxNew?: number } = {}
): Promise<SuggestResult> {
  const maxNew = Math.min(opts.maxNew ?? (opts.focusId ? 3 : 12), opts.focusId ? 4 : 14)

  // Existing pairs (active AND dismissed) block re-creation.
  const existing = await db.graphEdge.findMany({ where: { workspaceId } })
  const blocked = new Set(existing.map((e) => `${canonicalPair(e.fromId, e.toId).fromId}|${canonicalPair(e.fromId, e.toId).toId}`))

  let focus: { id: string; type: NodeType; title: string; about: string } | null = null
  let candidates: Candidate[] = []

  if (opts.focusId) {
    const [item, project, doc] = await Promise.all([
      db.knowledgeItem.findUnique({ where: { id: opts.focusId }, select: { workspaceId: true, id: true, title: true, summary: true, tags: true, topics: true } }),
      db.project.findUnique({ where: { id: opts.focusId }, select: { workspaceId: true, id: true, name: true, description: true } }),
      db.document.findUnique({ where: { id: opts.focusId }, select: { workspaceId: true, id: true, title: true, docType: true } }),
    ])
    const owned = (row: { workspaceId: string } | null): boolean => row !== null && row.workspaceId === workspaceId
    if (item && !owned(item)) return { created: [], considered: 0, skipped: 'Focus node not found' }
    if (project && !owned(project)) return { created: [], considered: 0, skipped: 'Focus node not found' }
    if (doc && !owned(doc)) return { created: [], considered: 0, skipped: 'Focus node not found' }
    if (item) {
      const tags = [...(safeJSON<string[]>(item.tags) ?? []), ...(safeJSON<string[]>(item.topics) ?? [])]
      focus = { id: item.id, type: 'note', title: item.title, about: [item.summary ?? '', tags.slice(0, 5).join(', ')].filter(Boolean).join(' · ').slice(0, 220) }
    } else if (project) {
      focus = { id: project.id, type: 'project', title: project.name, about: (project.description ?? '').slice(0, 220) }
    } else if (doc) {
      focus = { id: doc.id, type: 'document', title: doc.title, about: `${doc.docType} document` }
    }
    if (!focus) return { created: [], considered: 0, skipped: 'Focus node not found' }
    candidates = (await gatherCandidates(workspaceId, 40)).filter((c) => c.id !== focus!.id)
  } else {
    candidates = await gatherCandidates(workspaceId, 60)
  }

  if (candidates.length < 1) return { created: [], considered: candidates.length, skipped: 'Not enough nodes' }

  const ids = new Set(candidates.map((c) => c.id))
  if (focus) ids.add(focus.id)

  const listBlock = candidates.map(candidateLine).join('\n')
  const systemPrompt = focus
    ? `You are the connection engine of a knowledge workspace. You are given ONE focus item and a list of other items in the same workspace. Decide which existing items are genuinely related to the focus item — semantically, topically, or because they clearly belong together. Return JSON only:\n{"connections":[{"otherId":"<exact id from the list>","kind":"related|similar|supports|contradicts","reason":"<=90 chars, why they belong together","confidence":0.0-1.0}]}\nRules: only genuinely related items (max ${maxNew}); never invent ids; prefer fewer, high-quality connections; skip anything weak.`
    : `You are the connection engine of a knowledge workspace. You are given a list of items (notes, projects, documents). Find the most valuable MISSING connections between them — pairs that clearly belong together but are not linked yet. Return JSON only:\n{"connections":[{"fromId":"<id>","toId":"<id>","kind":"related|similar|supports|contradicts","reason":"<=90 chars","confidence":0.0-1.0}]}\nRules: only genuinely related pairs (max ${maxNew}); never invent ids; never pair an item with itself; prefer fewer, high-quality connections.`

  const userBlock = focus
    ? `FOCUS ITEM\n${candidateLine({ id: focus.id, type: focus.type, title: focus.title, about: focus.about })}\n\nOTHER ITEMS\n${listBlock}`
    : `ITEMS\n${listBlock}`

  let parsed: { connections?: { otherId?: string; fromId?: string; toId?: string; kind?: string; reason?: string; confidence?: number }[] }
  try {
    parsed = await chatJSON<{ connections?: { otherId?: string; fromId?: string; toId?: string; kind?: string; reason?: string; confidence?: number }[] }>({
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userBlock },
      ],
    })
  } catch {
    return { created: [], considered: candidates.length, skipped: 'AI unavailable' }
  }

  const raw = (parsed.connections ?? []).slice(0, maxNew + 4)
  const seen = new Set<string>()
  const toCreate: { fromId: string; toId: string; fromType: NodeType; toType: NodeType; kind: 'related' | 'similar' | 'supports' | 'contradicts'; reason: string | null; confidence: number }[] = []

  const typeById = new Map(candidates.map((c) => [c.id, c.type] as const))
  if (focus) typeById.set(focus.id, focus.type)

  for (const c of raw) {
    const aId = focus ? (c.otherId ?? '').trim() : (c.fromId ?? '').trim()
    const bId = focus ? focus.id : (c.toId ?? '').trim()
    if (!aId || !bId || aId === bId) continue
    if (!ids.has(aId) || !ids.has(bId)) continue
    const { fromId, toId } = canonicalPair(aId, bId)
    const key = `${fromId}|${toId}`
    if (blocked.has(key) || seen.has(key)) continue
    const fromType = typeById.get(fromId)
    const toType = typeById.get(toId)
    if (!fromType || !toType) continue
    seen.add(key)
    toCreate.push({
      fromId,
      toId,
      fromType,
      toType,
      kind: normalizeKind(c.kind),
      reason: (c.reason ?? '').slice(0, 120) || null,
      confidence: Math.min(0.99, Math.max(0.4, Number(c.confidence) || 0.75)),
    })
  }

  if (toCreate.length === 0) {
    await recordUsage(workspaceId, 'llm', 'graph-connect')
    return { created: [], considered: candidates.length }
  }

  // SQLite + Prisma: no skipDuplicates support — create per edge and treat
  // unique races (or any single failure) as a skip. Never throws.
  const created: GraphEdgeData[] = []
  for (const e of toCreate) {
    const row = await db.graphEdge
      .create({
        data: {
          workspaceId,
          fromId: e.fromId,
          fromType: e.fromType,
          toId: e.toId,
          toType: e.toType,
          kind: e.kind,
          reason: e.reason || null,
          origin: 'ai',
          confidence: e.confidence,
        },
      })
      .catch(() => null)
    if (row) {
      created.push({
        id: row.id,
        fromId: row.fromId,
        toId: row.toId,
        fromType: e.fromType,
        toType: e.toType,
        kind: e.kind,
        origin: 'ai' as const,
        reason: e.reason || null,
        confidence: e.confidence,
        createdAt: row.createdAt,
      })
    }
  }

  await recordUsage(workspaceId, 'llm', 'graph-connect')
  return { created, considered: candidates.length }
}

/** Create a user-made connection (manual mode). Returns the stored edge. */
export async function createManualEdge(
  workspaceId: string,
  aId: string,
  bId: string,
  kind: string,
  reason: string | null
): Promise<{ edge: GraphEdgeData; existing: boolean } | { error: string }> {
  const [itemA, projA, docA] = await Promise.all([
    db.knowledgeItem.findUnique({ where: { id: aId }, select: { workspaceId: true, id: true } }),
    db.project.findUnique({ where: { id: aId }, select: { workspaceId: true, id: true } }),
    db.document.findUnique({ where: { id: aId }, select: { workspaceId: true, id: true } }),
  ])
  const [itemB, projB, docB] = await Promise.all([
    db.knowledgeItem.findUnique({ where: { id: bId }, select: { workspaceId: true, id: true } }),
    db.project.findUnique({ where: { id: bId }, select: { workspaceId: true, id: true } }),
    db.document.findUnique({ where: { id: bId }, select: { workspaceId: true, id: true } }),
  ])
  const owns = (row: { workspaceId: string } | null) => row !== null && row.workspaceId === workspaceId
  const typeA: NodeType | null = owns(itemA) ? 'note' : owns(projA) ? 'project' : owns(docA) ? 'document' : null
  const typeB: NodeType | null = owns(itemB) ? 'note' : owns(projB) ? 'project' : owns(docB) ? 'document' : null
  if (!typeA || !typeB) return { error: 'One of the items could not be found.' }
  if (aId === bId) return { error: 'An item cannot be connected to itself.' }

  const { fromId, toId } = canonicalPair(aId, bId)
  const existing = await db.graphEdge.findFirst({ where: { workspaceId, fromId, toId } })
  const fromType = fromId === aId ? typeA : typeB
  const toType = fromId === aId ? typeB : typeA
  if (existing && !existing.dismissedAt) {
    return {
      edge: {
        id: existing.id,
        fromId: existing.fromId,
        toId: existing.toId,
        fromType,
        toType,
        kind: normalizeKind(existing.kind),
        origin: existing.origin === 'user' ? 'user' : 'ai',
        reason: existing.reason,
        confidence: existing.confidence,
        createdAt: existing.createdAt,
      },
      existing: true,
    }
  }
  const row =
    existing && existing.dismissedAt
      ? await db.graphEdge.update({
          where: { id: existing.id },
          data: { dismissedAt: null, origin: 'user', kind: normalizeKind(kind), reason: reason || existing.reason },
        })
      : await db.graphEdge.create({
          data: {
            workspaceId,
            fromId,
            fromType,
            toId,
            toType,
            kind: normalizeKind(kind),
            reason: reason || null,
            origin: 'user',
            confidence: 0.95,
          },
        })

  return {
    edge: {
      id: row.id,
      fromId: row.fromId,
      toId: row.toId,
      fromType,
      toType,
      kind: normalizeKind(row.kind),
      origin: 'user',
      reason: row.reason,
      confidence: row.confidence,
      createdAt: row.createdAt,
    },
    existing: false,
  }
}
