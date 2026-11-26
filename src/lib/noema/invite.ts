// Pending invitation handling.
// When an invited visitor needs to sign up / sign in before accepting, the
// invite token is stashed so the auth views can return to the invitation
// instead of dropping the visitor into their personal workspace.
'use client'

const STORAGE_KEY = 'noema:pendingInvite'

export function stashPendingInvite(token: string) {
  try {
    sessionStorage.setItem(STORAGE_KEY, token)
  } catch {
    // sessionStorage unavailable — the invite link can still be re-opened.
  }
}

export function takePendingInvite(): string | null {
  try {
    const token = sessionStorage.getItem(STORAGE_KEY)
    if (token) sessionStorage.removeItem(STORAGE_KEY)
    return token
  } catch {
    return null
  }
}

export function peekPendingInvite(): string | null {
  try {
    return sessionStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}
