// Lightweight hash router for the NOEMA single-page application.
// All product surfaces (marketing, auth, workspace) are views behind the "/"
// route, addressed with hash paths like #/app/knowledge/abc123.
'use client'

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useState } from 'react'

// SSR renders with path "/" (the hash never reaches the server). To keep the
// hydration tree identical, the client also starts at "/" and swaps to the
// real hash path in a layout effect — which runs before the first paint, so
// deep links never flash the home view and never hydration-mismatch.
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect

export interface RouterState {
  path: string
  query: URLSearchParams
  go: (path: string, opts?: { replace?: boolean }) => void
  back: () => void
}

const RouterContext = createContext<RouterState>({
  path: '/',
  query: new URLSearchParams(),
  go: () => undefined,
  back: () => undefined,
})

function parseHash(): { path: string; query: URLSearchParams } {
  const raw = window.location.hash.replace(/^#/, '') || '/'
  const [path, queryString] = raw.split('?')
  return {
    path: path.startsWith('/') ? path : `/${path}`,
    query: new URLSearchParams(queryString ?? ''),
  }
}

export function RouterProvider({ children }: { children: React.ReactNode }) {
  // Always initialize with the SSR-safe default. See useIsoLayoutEffect note above.
  const [state, setState] = useState(() => ({ path: '/', query: new URLSearchParams() }))

  useIsoLayoutEffect(() => {
    // Sync the real hash route before the browser paints.
    setState(parseHash())
    const onChange = () => {
      setState(parseHash())
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('hashchange', onChange)
    if (!window.location.hash) {
      // Normalize to "#/", but PRESERVE the query string — dropping it would
      // be a cross-document navigation (full reload), which would lose
      // OAuth returns like "/?code=<one-time PKCE code>" entirely. Keeping it
      // makes this a same-document hash-only navigation.
      window.location.replace(`${window.location.pathname}${window.location.search}#/`)
    }
    return () => window.removeEventListener('hashchange', onChange)
  }, [])

  const go = useCallback((path: string, opts?: { replace?: boolean }) => {
    const target = `#${path.startsWith('/') ? path : `/${path}`}`
    if (opts?.replace) {
      window.location.replace(target)
    } else if (window.location.hash === target) {
      // Same route — force re-render (e.g. "new conversation").
      setState(parseHash())
      window.scrollTo({ top: 0 })
    } else {
      window.location.hash = target
    }
  }, [])

  const back = useCallback(() => {
    window.history.back()
  }, [])

  return (
    <RouterContext.Provider value={{ ...state, go, back }}>
      {children}
    </RouterContext.Provider>
  )
}

export function useRouter() {
  return useContext(RouterContext)
}

/** Navigate from anywhere (outside React tree). */
export function navigate(path: string) {
  window.location.hash = `#${path.startsWith('/') ? path : `/${path}`}`
}
