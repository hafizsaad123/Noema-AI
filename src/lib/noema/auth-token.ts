// Bearer session token store (client-side).
//
// The product frontend is pre-rendered and hosted on a different origin than
// the API (Netlify frontend + Render API). httpOnly cookies do not travel
// cross-origin, so after sign-in the app also carries the session token in an
// Authorization: Bearer header. Same-origin deployments (local dev) keep
// working unchanged — the cookie still does the job there, and the header is
// simply extra insurance.
'use client'

const KEY = 'noema_token'

export function setAuthToken(token: string): void {
  try {
    localStorage.setItem(KEY, token)
  } catch {
    // Private mode / storage disabled — cookie auth still applies.
  }
}

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

export function clearAuthToken(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // ignore
  }
}
