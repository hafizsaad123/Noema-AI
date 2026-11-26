// Global state for the persistent AI sidebar — Noema's intelligence layer
// available from every workspace view. Any surface can open the sidebar,
// optionally seeding a question ("Ask Noema AI about this").
'use client'

import { create } from 'zustand'

interface AiSidebarState {
  open: boolean
  conversationId: string | null
  /** Question injected by another view; consumed (auto-sent) once on open. */
  pendingQuestion: string | null
  openSidebar: (opts?: { question?: string; conversationId?: string | null }) => void
  closeSidebar: () => void
  toggleSidebar: () => void
  setConversationId: (id: string | null) => void
  consumePendingQuestion: () => string | null
}

export const useAiSidebar = create<AiSidebarState>((set, get) => ({
  open: false,
  conversationId: null,
  pendingQuestion: null,

  openSidebar: (opts) =>
    set({
      open: true,
      ...(opts?.conversationId !== undefined ? { conversationId: opts.conversationId } : {}),
      ...(opts?.question ? { pendingQuestion: opts.question } : {}),
    }),

  closeSidebar: () => set({ open: false }),

  toggleSidebar: () => set((s) => ({ open: !s.open })),

  setConversationId: (id) => set({ conversationId: id }),

  consumePendingQuestion: () => {
    const q = get().pendingQuestion
    if (q) set({ pendingQuestion: null })
    return q
  },
}))
