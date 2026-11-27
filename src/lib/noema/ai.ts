// NOEMA AI provider abstraction.
// All model access is server-side only, behind this module, so the underlying
// provider/model can be changed without touching product code.
//
// Three interchangeable providers:
//
//   1. OpenAI-compatible REST — the production provider. Enabled by setting
//      OPENAI_API_KEY. Works with OpenAI, Groq, OpenRouter, Together and any
//      other OpenAI-compatible endpoint (OPENAI_BASE_URL + OPENAI_MODEL).
//
//   2. z-ai SDK — the built-in sandbox provider. Used when no OPENAI_API_KEY
//      is set and the SDK's environment is available (probed once, with a
//      5-minute backoff before re-probing).
//
//   3. Demo — when no provider is available: honest, deterministic responses
//      that keep the product fully navigable while explaining exactly how to
//      unlock full intelligence (set OPENAI_API_KEY).
import ZAI from 'z-ai-web-dev-sdk'
import { db } from '@/lib/db'

export class AIConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AIConfigError'
  }
}

export interface ChatOptions {
  messages: { role: 'system' | 'user' | 'assistant'; content: string }[]
  thinking?: boolean
  temperature?: number
  maxTokens?: number
}

// ---------------------------------------------------------------------------
// Provider selection
// ---------------------------------------------------------------------------

const OPENAI_DEFAULT_BASE = 'https://api.openai.com/v1'
const OPENAI_DEFAULT_MODEL = 'gpt-4o-mini'

interface OpenAIProvider {
  id: 'openai'
  baseUrl: string
  apiKey: string
  model: string
}
type Provider = OpenAIProvider | { id: 'zai' } | { id: 'demo' }

let provider: Provider | null = null
let zaiDisabledUntil = 0

function resolveProvider(): Provider {
  if (provider) return provider
  const apiKey = process.env.OPENAI_API_KEY?.trim()
  if (apiKey) {
    provider = {
      id: 'openai',
      baseUrl: (process.env.OPENAI_BASE_URL?.trim() || OPENAI_DEFAULT_BASE).replace(/\/+$/, ''),
      apiKey,
      model: process.env.OPENAI_MODEL?.trim() || OPENAI_DEFAULT_MODEL,
    }
  } else if (process.env.NEON_AI_GATEWAY_TOKEN?.trim() && process.env.NEON_AI_GATEWAY_BASE_URL?.trim()) {
    // Neon AI Gateway (Backend: Neon.tech) — injected into the Neon Function
    // automatically (aiGateway: true in neon.ts). OpenAI-compatible: the
    // chat-completions dialect lives under ${base}/v1. One Neon credential
    // reaches the whole model catalog. Needs prepaid AI Gateway credits on the
    // Neon org (Billing); until then requests fail with 403 and the callers
    // surface the error message.
    provider = {
      id: 'openai',
      baseUrl: `${process.env.NEON_AI_GATEWAY_BASE_URL!.trim().replace(/\/+$/, '')}/v1`,
      apiKey: process.env.NEON_AI_GATEWAY_TOKEN!.trim(),
      model: process.env.OPENAI_MODEL?.trim() || 'gpt-5-mini',
    }
  } else {
    provider = { id: 'zai' }
  }
  return provider
}

let zaiInstance: ZAI | null = null

async function getZai(): Promise<ZAI> {
  if (zaiInstance) return zaiInstance
  if (Date.now() < zaiDisabledUntil) {
    throw new AIConfigError('The built-in AI provider is not available in this environment.')
  }
  try {
    zaiInstance = await ZAI.create()
    return zaiInstance
  } catch {
    // Probe failed — the SDK's environment is not configured here. Back off
    // and use the demo provider until the probe succeeds again.
    zaiDisabledUntil = Date.now() + 300_000
    throw new AIConfigError('The built-in AI provider is not available in this environment.')
  }
}

// ---------------------------------------------------------------------------
// Demo provider — honest placeholder intelligence
// ---------------------------------------------------------------------------

const DEMO_NOTE =
  'Noema is running in demo intelligence mode (no AI provider key is set on the server), so this is a placeholder reply, not real reasoning. ' +
  'To unlock full AI — answers, drafting, research, task extraction, agents — set the OPENAI_API_KEY environment variable on the API service. Any OpenAI-compatible provider works (OpenAI, Groq, OpenRouter). See the "Enable full AI" section of DEPLOY.md.'

const DEMO_JSON_ERROR =
  'AI is not configured on this server, so structured AI features are unavailable. Set OPENAI_API_KEY (any OpenAI-compatible provider works — OpenAI, Groq, OpenRouter; see the "Enable full AI" section of DEPLOY.md) and try again.'

function demoChatText(opts: ChatOptions): string {
  const lastUser = [...opts.messages].reverse().find((m) => m.role === 'user')
  const echo = (lastUser?.content ?? '').replace(/\s+/g, ' ').trim().slice(0, 280)
  return echo ? `${DEMO_NOTE}\n\nYour request, for reference: "${echo}"` : DEMO_NOTE
}

async function demoStream(text: string, emit: (delta: string) => void): Promise<string> {
  // Stream in word-sized chunks so the streaming UX stays truthful.
  const pieces = text.split(/(\s+)/)
  for (const piece of pieces) {
    if (!piece) continue
    emit(piece)
    await new Promise((r) => setTimeout(r, 20))
  }
  return text
}

// ---------------------------------------------------------------------------
// OpenAI-compatible REST provider (fetch-based, zero extra dependencies)
// ---------------------------------------------------------------------------

interface OAICompletion {
  choices?: { message?: { content?: string }; delta?: { content?: string } }[]
}

async function openaiRequest(
  p: OpenAIProvider,
  body: Record<string, unknown>
): Promise<Response> {
  const res = await fetch(`${p.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${p.apiKey}`,
    },
    body: JSON.stringify({ model: p.model, ...body }),
    signal: AbortSignal.timeout(120_000),
  })
  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    throw new Error(
      `OpenAI-compatible request failed (${res.status}): ${detail.slice(0, 400)}`
    )
  }
  return res
}

async function openaiChat(p: OpenAIProvider, opts: ChatOptions): Promise<string> {
  const res = await openaiRequest(p, {
    messages: opts.messages,
    temperature: opts.temperature ?? 0.6,
    ...(opts.maxTokens ? { max_tokens: opts.maxTokens } : {}),
  })
  const json = (await res.json()) as OAICompletion
  return String(json.choices?.[0]?.message?.content ?? '').trim()
}

async function openaiStream(
  p: OpenAIProvider,
  opts: ChatOptions,
  emit: (delta: string) => void
): Promise<string> {
  const res = await openaiRequest(p, {
    messages: opts.messages,
    temperature: opts.temperature ?? 0.6,
    ...(opts.maxTokens ? { max_tokens: opts.maxTokens } : {}),
    stream: true,
  })
  if (!res.body) throw new Error('OpenAI-compatible stream unavailable')

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let full = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed.startsWith('data:')) continue
      const payload = trimmed.slice(5).trim()
      if (!payload || payload === '[DONE]') continue
      try {
        const json = JSON.parse(payload) as OAICompletion
        const delta = json.choices?.[0]?.delta?.content ?? json.choices?.[0]?.message?.content ?? ''
        if (delta) {
          full += delta
          emit(delta)
        }
      } catch {
        // partial JSON or keep-alive comment — ignore
      }
    }
  }
  return full
}

// ---------------------------------------------------------------------------
// Public API — chat, chatJSON, chatStream
// ---------------------------------------------------------------------------

/** Chat completion returning plain text content. */
export async function chat(opts: ChatOptions): Promise<string> {
  const p = resolveProvider()
  if (p.id === 'demo') return demoChatText(opts)
  if (p.id === 'openai') return openaiChat(p, opts)
  try {
    const zai = await getZai()
    const completion = await zai.chat.completions.create({
      messages: opts.messages,
      thinking: { type: opts.thinking ? 'enabled' : 'disabled' },
      temperature: opts.temperature ?? 0.6,
      ...(opts.maxTokens ? { max_tokens: opts.maxTokens } : {}),
    })
    return String(completion?.choices?.[0]?.message?.content ?? '').trim()
  } catch (err) {
    if (err instanceof AIConfigError) return demoChatText(opts)
    throw err
  }
}

/** Chat completion that must return valid JSON. Retries once. */
export async function chatJSON<T>(opts: ChatOptions): Promise<T> {
  const p = resolveProvider()
  if (p.id === 'demo') throw new AIConfigError(DEMO_JSON_ERROR)

  const run = async (): Promise<string> => {
    if (p.id === 'openai') {
      // JSON mode where supported; parseJSON below tolerates the rest.
      const res = await openaiRequest(p, {
        messages: opts.messages,
        temperature: opts.temperature ?? 0.2,
        ...(p.baseUrl.includes('api.openai.com') ? { response_format: { type: 'json_object' } } : {}),
      })
      const json = (await res.json()) as OAICompletion
      return String(json.choices?.[0]?.message?.content ?? '').trim()
    }
    const zai = await getZai()
    const completion = await zai.chat.completions.create({
      messages: opts.messages,
      thinking: { type: 'disabled' },
      temperature: opts.temperature ?? 0.2,
    })
    return String(completion?.choices?.[0]?.message?.content ?? '').trim()
  }

  let raw = await run()
  try {
    return parseJSON<T>(raw)
  } catch {
    raw = await run()
    return parseJSON<T>(raw)
  }
}

/**
 * Streaming chat completion. Calls onToken for every generated delta and
 * resolves with the full text. If the stream is unavailable or yields
 * nothing, falls back to a blocking completion (sending the full text as a
 * single token event) — callers never need a separate error path.
 */
export async function chatStream(
  opts: ChatOptions,
  onToken?: (delta: string) => void
): Promise<string> {
  const emit = (delta: string) => {
    if (delta) onToken?.(delta)
  }
  const p = resolveProvider()

  if (p.id === 'demo') {
    return demoStream(demoChatText(opts), emit)
  }

  if (p.id === 'openai') {
    try {
      const full = await openaiStream(p, opts, emit)
      if (!full.trim()) {
        const text = await openaiChat(p, opts)
        emit(text)
        return text
      }
      return full
    } catch {
      // Streaming failed — degrade to the blocking path.
      const text = await openaiChat(p, opts)
      emit(text)
      return text
    }
  }

  try {
    const zai = await getZai()
    const stream = (await zai.chat.completions.create({
      messages: opts.messages,
      thinking: { type: opts.thinking ? 'enabled' : 'disabled' },
      temperature: opts.temperature ?? 0.6,
      ...(opts.maxTokens ? { max_tokens: opts.maxTokens } : {}),
      stream: true,
    })) as unknown

    if (!stream || typeof (stream as ReadableStream<Uint8Array>).getReader !== 'function') {
      const text = await chat(opts)
      emit(text)
      return text
    }

    const reader = (stream as ReadableStream<Uint8Array>).getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let full = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed.startsWith('data:')) continue
        const payload = trimmed.slice(5).trim()
        if (!payload || payload === '[DONE]') continue
        try {
          const json = JSON.parse(payload) as {
            choices?: { delta?: { content?: string }; message?: { content?: string } }[]
          }
          const delta = json.choices?.[0]?.delta?.content ?? json.choices?.[0]?.message?.content ?? ''
          if (delta) {
            full += delta
            emit(delta)
          }
        } catch {
          // partial JSON or keep-alive comment — ignore
        }
      }
    }
    if (!full.trim()) {
      const text = await chat(opts)
      emit(text)
      return text
    }
    return full
  } catch (err) {
    if (err instanceof AIConfigError) {
      return demoStream(demoChatText(opts), emit)
    }
    // Streaming failed — degrade to the blocking path.
    const text = await chat(opts)
    emit(text)
    return text
  }
}

/** Tolerant JSON extraction from model output (handles ```json fences etc). */
export function parseJSON<T>(raw: string): T {
  let text = raw.trim()
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/)
  if (fence) text = fence[1].trim()
  // find first { or [ and last } or ]
  const candidates = [text.indexOf('{'), text.indexOf('[')].filter((i) => i >= 0)
  const start = candidates.length ? Math.min(...candidates) : -1
  const end = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'))
  if (start >= 0 && end > start) {
    text = text.slice(start, end + 1)
  }
  return JSON.parse(text) as T
}

// ---------------------------------------------------------------------------
// Tools: web search, page reading, vision
// ---------------------------------------------------------------------------

export interface WebSearchResult {
  url: string
  name: string
  snippet: string
  host_name?: string
  date?: string
}

export interface PageContent {
  title: string
  text: string
  url: string
}

/** Web search tool (used by research workflow). z-ai environments only. */
export async function webSearch(query: string, num = 5): Promise<WebSearchResult[]> {
  if (resolveProvider().id !== 'zai') return []
  try {
    const zai = await getZai()
    const results = await zai.functions.invoke('web_search', { query, num })
    return Array.isArray(results) ? (results as WebSearchResult[]) : []
  } catch {
    return []
  }
}

/** Page reader tool — fetches and extracts readable page content. */
export async function readPage(url: string): Promise<PageContent | null> {
  if (resolveProvider().id !== 'zai') return null
  try {
    const zai = await getZai()
    const result = await zai.functions.invoke('page_reader', { url })
    const html = String(result?.data?.html ?? '')
    const title = String(result?.data?.title ?? '')
    if (!html) return null
    const text = htmlToText(html)
    return { title, text, url: String(result?.data?.url ?? url) }
  } catch {
    return null
  }
}

/**
 * Vision text extraction (OCR). Works with the z-ai SDK in sandbox
 * environments and with any OpenAI-compatible vision model in production.
 * Returns null when no provider can see images.
 */
export async function visionText(prompt: string, imageDataUrl: string): Promise<string | null> {
  const p = resolveProvider()

  if (p.id === 'openai') {
    try {
      const res = await openaiRequest(p, {
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: imageDataUrl } },
            ],
          },
        ],
      })
      const json = (await res.json()) as OAICompletion
      return String(json.choices?.[0]?.message?.content ?? '').trim() || null
    } catch {
      return null
    }
  }

  if (p.id === 'zai') {
    try {
      const zai = await getZai()
      const completion = await zai.chat.completions.createVision({
        model: 'glm-4.5v',
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: imageDataUrl } },
            ],
          },
        ],
        thinking: { type: 'disabled' },
      })
      const text = String(
        (completion as { choices?: { message?: { content?: string } }[] })?.choices?.[0]
          ?.message?.content ?? ''
      ).trim()
      return text || null
    } catch {
      return null
    }
  }

  return null
}

/** Very light HTML → text conversion for captured pages. */
export function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<\/(p|div|section|article|li|h[1-6]|tr|blockquote)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Record a usage event (AI cost observability). */
export async function recordUsage(
  workspaceId: string,
  kind: 'llm' | 'search' | 'ingest' | 'agent' | 'web_research',
  detail?: string
) {
  try {
    await db.usageRecord.create({ data: { workspaceId, kind, detail } })
  } catch {
    // usage tracking must never break product flows
  }
}
