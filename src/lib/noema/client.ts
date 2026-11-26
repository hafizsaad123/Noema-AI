// Tiny API client for NOEMA views.
'use client'

import { getAuthToken } from './auth-token'

// The product frontend is pre-rendered and may be hosted on a different
// origin than the API (e.g. Netlify frontend + Render API). Unset in local
// dev, where the Next server serves both the SPA and the API.
export const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? ''

export function apiUrl(path: string): string {
  return path.startsWith('http') ? path : `${API_BASE}${path}`
}

function authHeaders(): Record<string, string> {
  const token = getAuthToken()
  return token ? { authorization: `Bearer ${token}` } : {}
}

export class ApiError extends Error {
  status: number
  data: Record<string, unknown>
  constructor(message: string, status: number, data: Record<string, unknown>) {
    super(message)
    this.status = status
    this.data = data
  }
}

/**
 * Auth-aware fetch: prefixes the API base URL and attaches the Bearer
 * session token when present. Use for one-off fetches (downloads, keepalive
 * saves); use api()/apiStream() for everything else.
 */
export async function authFetch(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(apiUrl(path), {
    ...init,
    headers: {
      ...(init.body && !(init.body instanceof FormData)
        ? { 'content-type': 'application/json' }
        : {}),
      ...authHeaders(),
      ...(init.headers as Record<string, string> | undefined),
    },
  })
}

export async function api<T = Record<string, unknown>>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await authFetch(path, { ...options, cache: 'no-store' })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new ApiError((data as { error?: string }).error ?? 'Request failed', res.status, data)
  }
  return data as T
}

/**
 * Download a file from the API with full auth. Plain <a href> links cannot
 * carry the Authorization header (and cookies don't travel cross-origin), so
 * authenticated downloads go through this helper: fetch blob → trigger the
 * browser download with the server-provided filename.
 */
export async function apiDownload(path: string, fallbackName = 'download'): Promise<void> {
  const res = await authFetch(path)
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
    throw new ApiError(String(data.error ?? 'Download failed'), res.status, data)
  }
  const blob = await res.blob()
  const disposition = res.headers.get('content-disposition') ?? ''
  const match = disposition.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i)
  const name = match?.[1] ? decodeURIComponent(match[1]) : fallbackName
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export const jsonBody = (body: unknown): RequestInit => ({
  method: 'POST',
  body: JSON.stringify(body),
})

// ---------------------------------------------------------------------------
// SSE streaming client — used by the ask pipeline (full page + AI sidebar)
// ---------------------------------------------------------------------------

export interface AskStreamEvent {
  type: 'meta' | 'status' | 'token' | 'done' | 'error'
  conversationId?: string
  accessMode?: 'none' | 'permission' | 'full'
  text?: string
  error?: string
  message?: unknown
}

export interface AskStreamHandlers {
  onMeta?: (conversationId: string, accessMode: 'none' | 'permission' | 'full') => void
  onStatus?: (text: string) => void
  onToken?: (delta: string) => void
  onDone?: (message: unknown) => void
  onError?: (message: string) => void
}

/**
 * POST an ask request and consume its SSE stream. Non-2xx responses throw
 * ApiError (same contract as api()). Stream-level failures are surfaced via
 * onError; the promise resolves when the stream ends.
 */
export async function apiStream(
  path: string,
  body: unknown,
  handlers: AskStreamHandlers
): Promise<void> {
  const res = await fetch(apiUrl(path), {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...authHeaders() },
    body: JSON.stringify(body),
    cache: 'no-store',
  })
  if (!res.ok || !res.body) {
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
    throw new ApiError(String(data.error ?? 'Request failed'), res.status, data)
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const events = buffer.split('\n\n')
    buffer = events.pop() ?? ''
    for (const evt of events) {
      const line = evt.trim()
      if (!line.startsWith('data:')) continue
      let parsed: AskStreamEvent
      try {
        parsed = JSON.parse(line.slice(5).trim()) as AskStreamEvent
      } catch {
        continue
      }
      if (parsed.type === 'meta' && parsed.conversationId) {
        handlers.onMeta?.(parsed.conversationId, parsed.accessMode ?? 'permission')
      } else if (parsed.type === 'status' && parsed.text) {
        handlers.onStatus?.(parsed.text)
      } else if (parsed.type === 'token' && parsed.text) {
        handlers.onToken?.(parsed.text)
      } else if (parsed.type === 'done') {
        handlers.onDone?.(parsed.message)
      } else if (parsed.type === 'error') {
        handlers.onError?.(parsed.error ?? 'Something went wrong')
      }
    }
  }
}
