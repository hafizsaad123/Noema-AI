# NOEMA v4 — "Ink & Gold" Design Brief

Premium, modern, seamless. This is the single source of truth for the v4 redesign.
Read this fully before touching any component.

## Philosophy

A precise, premium evolution of NOEMA: warm **porcelain** canvas, deep **ink** typography,
hairline structure, and one confident **gold** accent used like a marker — sparingly,
deliberately, always meaningful. Quiet white surfaces with layered ambient shadows.
Frosted-glass chrome. Spring-physics motion. Nothing loud, everything considered.

**Do:** restraint, hierarchy, generous whitespace, tabular numerals for data, subtle motion.
**Don't:** gradients everywhere, chunky 3D, blue/indigo, heavy borders, rainbow accents.

## Core tokens (defined in `src/app/globals.css`)

| Token      | Light value | Usage |
|------------|-------------|-------|
| background | `#F7F6F2` warm porcelain | page canvas |
| card       | `#FFFFFF` | panels, cards, popovers |
| foreground | `#1B1913` ink | text |
| primary    | `#17140E` ink-black | primary buttons (shadcn `Button` default) |
| brand      | `#FFD23F` gold | the mark, active states, key gestures only |
| brand-deep | `#B8860B` | gold text/links on light surfaces |
| muted-foreground | `#77715F` | secondary text |
| border     | `#E8E4D9` hairline | structure |

Dark sections: wrap in `.noema-dark` (flips all tokens to charcoal `#14120D`).
NEVER use blue/indigo. Semantic: success `#0E7A4B`, warning `#B54708`, destructive `#D92D20`.

## Typography — Inter everywhere

- Inter is the only UI typeface (already loaded). Geist Mono ONLY for code blocks.
- Display headings: `.noema-display` (hero, ~3rem+) / `.noema-display-sm` (page titles) — tight tracking, weight 620–640.
- Labels: `.noema-label` (11px, 600, 0.1em tracking, uppercase).
- Numbers/metrics/timestamps: `.noema-count` (tabular figures).
- Body: 14–15px, leading-relaxed. `text-muted-foreground` for supporting lines.

## CSS classes available (keep using these, do NOT invent new colors)

**Surfaces:** `.noema-panel` (white floating panel), `.noema-inset` (quiet inset), `.noema-glass` (frosted chrome), `.noema-card` (interactive card w/ hover lift + pointer-follow gold glow), `.bento-card` (marketing grid card), `.noema-topline` (gold gradient hairline on top edge).
**Backgrounds:** `.noema-mesh` (gold ambient light), `.noema-grid` + `.noema-grid-fade` (fine grid), `.noema-dots` (dark sections), `.noema-grain` (paper texture), `.noema-dark` (dark scope).
**Buttons:** `.btn-3d` (gold primary CTA), `.btn-3d-ink` (ink-black CTA — use for "Open workspace" style actions), `.btn-3d-cream` (bright secondary on dark), `.btn-3d-outline` (quiet secondary), all with `.noema-press`. shadcn `Button` default variant is now ink-black — use it for in-app primary actions; `variant="outline"` for secondary; `variant="ghost"` for tertiary.
**Chips/meta:** `.noema-chip` (`data-tone="brand|success|warning|danger"`), `.noema-label`, `.noema-kbd` (keyboard hints), `.noema-dot` (`data-tone`, `data-pulse`), `.noema-seg`/`.noema-seg-item` (segmented control).
**Motion helpers:** `.noema-lift`, `.noema-press`, `.noema-link` (animated underline), `.noema-rise`, `.noema-view-in`, `.noema-shimmer`, `.noema-pulse`, `.noema-float`, `.noema-spin-slow`, `.noema-marquee` + `.noema-marquee-mask`, `.noema-aurora`.
**Text:** `.noema-mark` (+ `.noema-mark-animate`) gold marker highlight, `.noema-gradient-text`, `.noema-display`, `.noema-display-sm`, `.noema-count`.
**Misc:** `.noema-scroll` (custom scrollbar), `.noema-prose` (markdown), `.noema-cite`, `.noema-glow`/`.noema-glow-sm`, `.noema-shadow-soft|panel|lift|pop`.

## Motion — `@/components/noema/shared/motion`

```tsx
import { Reveal, Stagger, StaggerItem, FadeIn, PageFade, AnimatedNumber, HoverGlow, EASE, SPRING } from '@/components/noema/shared/motion'
```

- `Reveal` — fade+rise on scroll into view (`delay`, `y`, `once`).
- `Stagger` + `StaggerItem` — orchestrated group entrance (nav lists, card grids, feature rows).
- `FadeIn` — mount entrance.
- `AnimatedNumber` — counts up in view (`format` optional).
- `HoverGlow` — card wrapper with pointer-tracking gold interior light (use for feature/bento cards).
- `EASE = [0.32, 0.72, 0, 1]`, `SPRING` — use for framer-motion transitions.

Motion rules: entrances ≤ 550ms, stagger gaps 60–80ms, hover transitions ~160–300ms.
Everything must degrade under `prefers-reduced-motion` (the primitives handle it).

## Page anatomy (app views)

```tsx
import { PageHeader, PageToolbar, StatTile } from '@/components/noema/shared/page'

<PageHeader eyebrow="Knowledge" title="Library"
  description="Everything you've captured, understood and connected."
  actions={<>...</>} />
<PageToolbar>...</PageToolbar>  {/* filters / search / view switches */}
```

Layout: content max-w-6xl+ px-5 sm:px-8 py-6, `space-y-6`. Cards `p-5`/`p-6`, gaps `gap-4`/`gap-6`.
Long lists: `max-h-96 overflow-y-auto noema-scroll`.

## Hard rules

1. **Preserve ALL logic exactly**: hooks, state, effects, API calls (`api`/`jsonBody`), handlers, router calls, query keys, props contracts. Restyle markup/layout only — never alter data flow.
2. Keep every import path valid; only add imports you need.
3. TypeScript strict — no `any`, no unused vars.
4. Accessibility: semantic elements, aria labels on icon buttons, `sr-only` where needed, focus states.
5. Responsive: mobile-first; sidebar collapses to sheet; grids stack (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-*`).
6. NO blue/indigo anywhere. NO new font families. NO inline hex colors except gold/ink brand hexes already in tokens (prefer CSS vars/classes).
7. Icons: lucide-react, `h-4 w-4`/`h-5 w-5`, `aria-hidden="true"`.
8. Don't touch files outside your assigned scope.

---

# v6 — PRODUCTIVITY LAYER (ClickUp-grade)

The v6 pass turns Noema AI into a ClickUp-grade productivity workspace.
Everything below is IN ADDITION to v4/v5 rules — all prior rules still apply.

## New shared primitives (use these; do not reinvent)

```tsx
import { TaskStatusChip, TaskPriorityChip, DueDateChip, TaskStatusSelect, TaskPrioritySelect, AssigneeBadge, TASK_STATUSES, TASK_PRIORITIES, TaskData, TaskCounts } from '@/components/noema/shared/task-ui'
```

**CSS (globals.css):**
- `.noema-row` — dense list row; hover lifts border+shadow; `data-selected="true"` shows gold left bar.
- `.noema-kanban` / `.noema-kanban-col` (`data-drop-active="true"` gold highlight) / `.noema-kanban-card` (`data-dragging="true"` lifts+tilts).
- `.noema-checkbtn` — animated circular check (`data-checked="true"` draws the checkmark with a spring pop).
- `.noema-quickadd` — inline composer row; `data-active="true"` blooms into a gold focus field.
- `.noema-viewbar` — sticky glass toolbar under the page header.
- `.noema-cal-grid` / `.noema-cal-cell` (`data-today`, `data-outside`).
- `.noema-bulkbar` — floating selection action pill.
- `.noema-inline-edit` — looks like text, behaves like an input.
- `.noema-side-section` / `.noema-side-label` — grouped sidebar nav sections.
- `.noema-kbd` — keyboard hint pill.

## Tasks — the new execution layer

- Route `#/app/tasks`, API `/api/tasks` (GET list+counts, POST create),
  `/api/tasks/[id]` (PATCH/DELETE), `/api/tasks/bulk` (complete|reopen|move|delete|setPriority|setProject),
  `/api/tasks/reorder` (kanban dnd: `{updates:[{id,status,order}]}`),
  `/api/tasks/extract` (AI proposes tasks from knowledge/document/text).
- Statuses: todo / in_progress / review / done (color-coded chips from task-ui).
- Priorities: urgent / high / normal / low.
- Board view uses @dnd-kit (installed): DndContext + SortableContext per column,
  cross-column moves PATCH status+order via /api/tasks/reorder.
- Team members for assignee dropdown: GET /api/team → `members[]` with `userId, name, email, avatarColor, isYou`.

## Command palette

`<CommandPalette />` is mounted at the app root (page.tsx) — Cmd/Ctrl+K anywhere
in the workspace opens it. Views can deep-link with query flags
(`/app/tasks?new=1` opens the quick-add, `?focus=<id>` opens a task detail).

## ClickUp interaction rules

1. Every list row is hover-alive (bg tint + reveal actions) and 44px+ touch targets.
2. Destructive/secondary actions live in row hover menus, primary action is one click.
3. Multi-select with checkboxes reveals a `.noema-bulkbar` (count + bulk actions).
4. View switches (List/Board/Calendar) use `.noema-seg` segmented control; persist
   the choice in component state per session.
5. Empty states use `<EmptyState>` with a direct call-to-action — no dead ends.
6. Skeletons on load (`LoadingRows`/`SkeletonCard`), optimistic updates where safe,
   `toast` (sonner) feedback for every mutation.
7. Motion: entrances ≤ 400ms, hover 140–200ms; use existing framer primitives
   (FadeIn, Stagger, SPRING) — nothing slower, nothing bouncy beyond taste.

---

# v7 — CLICKUP-GRADE CREATIVE SUITE (dark workspace + 6 new modules)

The v7 pass turns the workspace into a full ClickUp-grade product: a dark
three-zone shell plus Chats, Whiteboards, Forms, Artifacts, upgraded Docs and
the ClickUp Inbox. All prior rules still apply.

## Dark app scope

The authenticated shell runs inside `.noema-dark` (and toggles `html.dark`
while mounted, so portaled dialogs/sheets/toasts/palette inherit the same
tokens). Marketing + auth + public form pages stay porcelain light. Everything
is token-driven — `bg-card`, `text-foreground`, `border-border`, etc. — so
both scopes stay consistent. NEVER hardcode colors in chrome.

## Shell (src/components/noema/app/shell.tsx)

- **Icon rail** (5rem): brand mascot → New menu → zones: Home, Knowledge,
  Chats, Tasks, Noema AI (mascot icon), Docs, Boards, Forms, Artifacts, More;
  bottom: Upgrade (gold) + account. `.noema-rail` / `.noema-rail-btn`
  (`[data-active]` gold pill) / `.noema-rail-icon` / `.noema-rail-label`.
- **Contextual sidebar** (17rem, `⌘B` collapses, persisted): contents switch
  per zone (channels list for Chats, recent docs for Docs, recent boards,
  recent AI chats for the AI zone…). `.noema-ctx-sidebar` / `.noema-ctx-scroll`.
- **Topbar** (56px glass): workspace switcher left, centered search pill
  (`Search ⌘K` + divider + gold `AI Sidebar` chip → toggles the persistent AI
  panel) — `.noema-searchpill` + `.noema-searchpill-aichip`; right: ⌘B toggle,
  notifications, AI toggle, avatar.
- **Full-bleed routes** render without the max-w-6xl container:
  `/app/whiteboards/:id`, `/app/chats/:id`, `/app/graph`.

## New modules

- **Chats** — REST `/api/channels(/:id/messages)` + socket.io mini-service
  (`mini-services/chat-service`, port 3003, gateway URL `/?XTransformPort=3003`,
  authenticates by forwarding the session cookie to the Next API; 5s poll
  fallback keeps chat alive without the service). Bubbles: `.noema-bubble`
  (`[data-mine]` gold tint) + `.noema-bubble-typing`; composer in
  `.noema-heroline`.
- **Whiteboards** — FigJam-style infinite canvas (`.noema-wb-canvas` dotted
  grid): stickies (5 warm pastels), text, rect, ellipse, arrow objects; select/
  move/resize, pan/zoom, undo/redo, PNG export, debounced save. Scene JSON in
  `Whiteboard.data`. Shared types: `whiteboard-types.ts`.
- **Forms** — Google-Forms-style builder + public light-theme submit page at
  `#/f/:slug` (7 question types, share link, responses dashboard with per-
  question aggregates). `.noema-form-q` (`[data-active]` gold ring),
  `.noema-form-opt`.
- **Artifacts** — Claude-style: AI generate (`/api/artifacts/generate`) +
  refine (`/api/artifacts/:id/refine`) via `chat()` in `lib/noema/ai.ts`;
  split editor/preview with sandboxed iframe live previews for html/react/
  mermaid (CDN + postMessage handshake), markdown via AnswerMarkdown.
  `.noema-heroline` composer, `.noema-suggest` cards, `.noema-codeblock`.
- **Docs import/export** — import .md/.txt/.csv/.json/.docx/.pptx/.xlsx via
  JSZip extraction (+ .pdf best-effort via AI) at `/api/documents/import`;
  export .md/.txt/.html/print-to-PDF via `shared/doc-export.ts`.
- **Inbox** — ClickUp tabs Primary/Other/Later/Cleared (`.noema-tabbar`/
  `.noema-tab` + `.noema-tab-count`), filter pill, Clear all, and the Inbox
  Zero empty state (mascot + `.noema-motivate` quote with `.noema-motivate-mark`).

## Notes

- `remark-gfm` is enabled in `AnswerMarkdown` — tables render everywhere.
- Toasts render bottom-right with `offset` so they clear the floating AI
  launcher button.
- New routes must be added to BOTH `page.tsx` (view wiring) and the command
  palette + shell ctx sidebar.
