// NOEMA retrieval — hybrid search over workspace knowledge.
//
// Architecture (honest, no fake vectors):
//   Stage 0: Agentic query expansion — the user's imprecise memory is
//            rewritten into several complementary keyword queries.
//   Stage 1: BM25-style lexical retrieval over chunk text + title/topics,
//            run for every query variant and merged by best score.
//   Stage 2: LLM semantic reranking for conversational queries (Ask NOEMA).
//   All candidate filtering happens BEFORE any AI call: workspace + project +
//   visibility + trash/archive scopes are enforced at the database level.
import { db } from '@/lib/db'
import { chat, chatJSON } from './ai'

export interface SearchHit {
  itemId: string
  title: string
  contentType: string
  status: string
  projectId: string | null
  chunkId: string | null
  snippet: string
  section: string | null
  score: number
  topics: string[]
}

export interface SearchOptions {
  workspaceId: string
  userId: string
  projectId?: string | null
  /** restrict to specific items (e.g. "ask about this item") */
  itemIds?: string[]
  limit?: number
}

// ---------------------------------------------------------------------------
// Tokenizer
// ---------------------------------------------------------------------------

const STOPWORDS = new Set(
  'a an the and or but if then else for of to in on at by with from as is are was were be been being it its this that these those i you he she we they what which who whom whose when where why how do does did doing have has had having not no nor so than too very can will just should now'.split(' ')
)

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t))
}

// ---------------------------------------------------------------------------
// BM25 scoring
// ---------------------------------------------------------------------------

function bm25Scores(queryTokens: string[], docs: { tokens: string[] }[]): number[] {
  const k1 = 1.5
  const b = 0.75
  const N = docs.length
  if (!N) return []
  const docLen = docs.map((d) => d.tokens.length)
  const avgLen = docLen.reduce((a, b2) => a + b2, 0) / N
  const df = new Map<string, number>()
  docs.forEach((d) => {
    const seen = new Set(d.tokens)
    seen.forEach((t) => df.set(t, (df.get(t) ?? 0) + 1))
  })
  return docs.map((d, i) => {
    const tf = new Map<string, number>()
    d.tokens.forEach((t) => tf.set(t, (tf.get(t) ?? 0) + 1))
    let score = 0
    for (const qt of queryTokens) {
      const f = tf.get(qt)
      if (!f) continue
      const n = df.get(qt) ?? 0
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5))
      score += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * (docLen[i] / avgLen)))
    }
    return score
  })
}

function makeSnippet(text: string, queryTokens: string[], len = 620): string {
  if (text.length <= len) return text
  const lower = text.toLowerCase()
  let best = 0
  let bestScore = -1
  for (let i = 0; i < Math.max(1, text.length - len); i += 48) {
    const window = lower.slice(i, i + len)
    let score = 0
    for (const t of queryTokens) if (window.includes(t)) score++
    if (score > bestScore) {
      bestScore = score
      best = i
    }
  }
  const snippet = text.slice(best, best + len)
  return (best > 0 ? '…' : '') + snippet + (best + len < text.length ? '…' : '')
}

// ---------------------------------------------------------------------------
// Public search
// ---------------------------------------------------------------------------

export async function searchKnowledge(
  query: string,
  opts: SearchOptions
): Promise<SearchHit[]> {
  const limit = opts.limit ?? 12
  const queryTokens = tokenize(query)
  if (!queryTokens.length) return []

  const where: Record<string, unknown> = {
    workspaceId: opts.workspaceId,
    deletedAt: null,
    status: 'ready',
    OR: [{ visibility: 'workspace' }, { creatorId: opts.userId }],
  }
  if (opts.projectId) where.projectId = opts.projectId
  if (opts.itemIds) where.id = { in: opts.itemIds }

  const items = await db.knowledgeItem.findMany({
    where,
    include: { chunks: true },
    take: 400,
  })
  if (!items.length) return []

  // Build doc list: one doc per chunk + one whole-item doc (title/topics).
  interface Doc {
    itemId: string
    chunkId: string | null
    text: string
    section: string | null
    isTitle: boolean
    tokens: string[]
  }
  const docs: Doc[] = []
  for (const item of items) {
    // Item-level doc: title + topics + entities (enrichment output) — makes
    // company names and people searchable even when chunk wording differs.
    const meta = [
      item.title,
      ...(safeJSON<string[]>(item.topics) ?? []),
      ...(safeJSON<string[]>(item.entities) ?? []),
    ].join(' ')
    docs.push({
      itemId: item.id,
      chunkId: null,
      text: meta,
      section: null,
      isTitle: true,
      tokens: tokenize(meta),
    })
    for (const chunk of item.chunks) {
      docs.push({
        itemId: item.id,
        chunkId: chunk.id,
        text: chunk.text,
        section: chunk.section,
        isTitle: false,
        tokens: tokenize(chunk.text),
      })
    }
  }

  const scores = bm25Scores(queryTokens, docs)
  const ranked = docs
    .map((d, i) => ({ d, score: scores[i] }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)

  // Merge: best hit per item (prefer chunk-level match), title boost.
  const byItem = new Map<string, SearchHit>()
  for (const { d, score } of ranked) {
    const item = items.find((it) => it.id === d.itemId)!
    const existing = byItem.get(d.itemId)
    const finalScore = score * (d.isTitle ? 1.35 : 1)
    if (!existing) {
      byItem.set(d.itemId, {
        itemId: item.id,
        title: item.title,
        contentType: item.contentType,
        status: item.status,
        projectId: item.projectId,
        chunkId: d.chunkId,
        snippet: d.isTitle
          ? makeSnippet(item.extractedText ?? item.content ?? '', queryTokens)
          : makeSnippet(d.text, queryTokens),
        section: d.section,
        score: finalScore,
        topics: safeJSON<string[]>(item.topics) ?? [],
      })
    } else if (!existing.chunkId && d.chunkId) {
      existing.chunkId = d.chunkId
      existing.snippet = makeSnippet(d.text, queryTokens)
      existing.section = d.section
      existing.score = Math.max(existing.score, finalScore)
    }
    if (byItem.size >= limit * 2) break
  }

  return Array.from(byItem.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
}

export function safeJSON<T>(raw: string | null | undefined): T | null {
  if (!raw) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Agentic query expansion — the "search strategy" step (spec §04 STEP 2).
//
// Users describe memories imprecisely ("the invoice from the electrical
// supplier around August, maybe 200k"). One BM25 pass on the raw wording
// misses documents whose vocabulary differs. Before searching, Noema AI
// rewrites the request into several complementary retrieval queries:
// entity-focused, date/amount-focused, and paraphrased variants.
// Every query runs against the same permission-filtered corpus and the
// per-item best score wins. Expansion failure degrades to the original
// query — never to an empty result.
// ---------------------------------------------------------------------------

export async function expandQueries(question: string): Promise<string[]> {
  const trimmed = question.trim()
  if (trimmed.length < 8) return []
  try {
    const out = await chatJSON<{ queries: string[] }>({
      messages: [
        {
          role: 'system',
          content:
            'You prepare search queries for a company knowledge base (notes, invoices, contracts, spreadsheets, presentations, reports). ' +
            'The user remembers something imprecisely and describes it in their own words. Rewrite their request into 3-5 SHORT keyword search queries (each under 10 words) that a lexical search engine could match against document text. Cover different angles:\n' +
            '1. Document type in the words companies actually use — presentation→"deck slides proposal", invoice→"invoice bill receipt", contract→"agreement contract terms".\n' +
            '2. Synonyms and morphological variants of the key nouns — branding→"brand rebrand identity", expenses→"expenses spending costs", client→"client customer".\n' +
            '3. Named entities you can infer (companies, people, products).\n' +
            '4. Approximate dates as year/month words and amounts as digits AND words (e.g. "200000", "200k").\n' +
            'Do NOT answer the question. Return JSON: {"queries": ["...", "..."]}',
        },
        { role: 'user', content: trimmed },
      ],
    })
    const queries = (out.queries ?? [])
      .map((q) => String(q).trim())
      .filter((q) => q.length > 2 && q.length < 200)
      .slice(0, 5)
    return queries
  } catch {
    return []
  }
}

/**
 * Agentic search: expand the user's imprecise description into several
 * queries, run them all, and merge by best score per item. Falls back to a
 * single pass over the original question when expansion is unavailable.
 */
export async function agenticSearch(
  question: string,
  opts: SearchOptions
): Promise<SearchHit[]> {
  const variants = await expandQueries(question)
  const queries = [question, ...variants.filter((q) => q !== question)]

  if (queries.length === 1) {
    return searchKnowledge(queries[0], opts)
  }

  // Run all query variants; merge by best score per item.
  const merged = new Map<string, SearchHit>()
  for (const query of queries) {
    const hits = await searchKnowledge(query, { ...opts, limit: opts.limit ?? 10 })
    for (const hit of hits) {
      const existing = merged.get(hit.itemId)
      if (!existing || hit.score > existing.score) {
        merged.set(hit.itemId, hit)
      } else if (!existing.snippet && hit.snippet) {
        // Keep the more informative snippet if scores are close.
        existing.snippet = hit.snippet
      }
    }
  }
  return Array.from(merged.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, opts.limit ?? 10)
}

// ---------------------------------------------------------------------------
// LLM rerank — semantic relevance selection for conversational queries
// ---------------------------------------------------------------------------

export interface RerankCandidate {
  itemId: string
  title: string
  snippet: string
}

/** Returns itemIds the model judges relevant to the question. */
export async function rerankWithLLM(
  question: string,
  candidates: RerankCandidate[]
): Promise<Set<string>> {
  if (candidates.length <= 3) return new Set(candidates.map((c) => c.itemId))
  try {
    const list = candidates
      .map((c, i) => `[${i + 1}] ${c.title}\n${c.snippet.slice(0, 220)}`)
      .join('\n\n')
    const out = await chat({
      messages: [
        {
          role: 'system',
          content:
            'You are a retrieval relevance judge. Given a user question and candidate passages, return ONLY a JSON array of the candidate numbers that contain information relevant to answering the question. Include candidates that partially help. If none are relevant return []. Format: {"relevant": [1, 3]}',
        },
        { role: 'user', content: `Question: ${question}\n\nCandidates:\n${list}` },
      ],
      temperature: 0,
    })
    const m = out.match(/\{[\s\S]*\}/)
    if (!m) return new Set(candidates.map((c) => c.itemId))
    const parsed = JSON.parse(m[0]) as { relevant: number[] }
    const keep = new Set<string>()
    for (const n of parsed.relevant ?? []) {
      const c = candidates[n - 1]
      if (c) keep.add(c.itemId)
    }
    // Never drop everything when lexical search found strong candidates.
    return keep.size ? keep : new Set(candidates.map((c) => c.itemId))
  } catch {
    return new Set(candidates.map((c) => c.itemId))
  }
}
