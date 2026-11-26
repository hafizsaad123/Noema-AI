// Session/state store for the NOEMA SPA (zustand).
'use client'

import { create } from 'zustand'
import { authFetch } from '@/lib/noema/client'
import { clearAuthToken } from '@/lib/noema/auth-token'
import type { SessionData, NotificationData } from '@/components/noema/shared/types'

interface SessionState {
  session: SessionData | null
  loading: boolean
  refresh: () => Promise<void>
  logout: () => Promise<void>
  switchWorkspace: (workspaceId: string) => Promise<void>
  notifications: NotificationData[]
  unread: number
  refreshNotifications: () => Promise<void>
  markNotificationsRead: (id?: string) => Promise<void>
}

export const useSessionStore = create<SessionState>((set, get) => ({
  session: null,
  loading: true,
  notifications: [],
  unread: 0,

  refresh: async () => {
    try {
      const res = await authFetch('/api/auth/me', { cache: 'no-store' })
      const data = await res.json()
      if (data.authenticated) {
        set({ session: data, loading: false })
        void get().refreshNotifications()
      } else {
        set({ session: null, loading: false, notifications: [], unread: 0 })
      }
    } catch {
      set({ session: null, loading: false })
    }
  },

  logout: async () => {
    await authFetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined)
    clearAuthToken()
    set({ session: null, notifications: [], unread: 0 })
  },

  switchWorkspace: async (workspaceId) => {
    await authFetch('/api/workspaces/switch', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ workspaceId }),
    })
    await get().refresh()
  },

  refreshNotifications: async () => {
    try {
      const res = await authFetch('/api/notifications', { cache: 'no-store' })
      if (!res.ok) return
      const data = await res.json()
      set({ notifications: data.notifications ?? [], unread: data.unread ?? 0 })
    } catch {
      // ignore
    }
  },

  markNotificationsRead: async (id) => {
    await authFetch('/api/notifications/read', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(id ? { id } : {}),
    }).catch(() => undefined)
    await get().refreshNotifications()
  },
}))
