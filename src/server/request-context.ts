// NOEMA request context — AsyncLocalStorage holding the current API request.
//
// The API runs as a Netlify Function in production and through the same bundle
// locally (api-server + Next dev rewrites). Route handlers are plain
// (Request, { params }) => Response functions shared by both hosts, so the
// current request travels through AsyncLocalStorage rather than Next.js's
// request APIs (next/headers), which only exist inside a Next server.
//
// src/server/router.ts wraps every dispatch in requestStorage.run(...), and
// queued Set-Cookie values are merged into the final response there.
import { AsyncLocalStorage } from 'node:async_hooks'

export interface RequestContext {
  request: Request
  /** Set-Cookie values queued during the handler; the router merges them. */
  setCookies: string[]
}

export const requestStorage = new AsyncLocalStorage<RequestContext>()

/** The request-scoped context, or null outside a routed request. */
export function requestContext(): RequestContext | null {
  return requestStorage.getStore() ?? null
}

/** Queue a Set-Cookie header value on the current request's response. */
export function queueSetCookie(value: string): void {
  const ctx = requestStorage.getStore()
  if (ctx) ctx.setCookies.push(value)
}
