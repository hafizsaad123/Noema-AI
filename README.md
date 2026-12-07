# Noema AI

**Noema AI is an agentic AI knowledge workspace.** Capture once, understand deeply, retrieve naturally, act confidently — your knowledge, understood; your work, moved forward.

Noema is a single product with everything behind one fast, pre-rendered frontend: notes, documents, knowledge graph, tasks, team chats, whiteboards, forms, artifacts, and a Noema AI command bar that turns knowledge into finished work.

![Stack](https://img.shields.io/badge/frontend-Netlify-00AD9F) ![Stack](https://img.shields.io/badge/backend-Netlify_Functions-00AD9F) ![Stack](https://img.shields.io/badge/database-Supabase-3FCF8E)

## Features

- **Knowledge** — notes, web captures, file uploads (PDF, DOCX, XLSX, PPTX, images via OCR, text formats), automatic extraction, AI summaries and topics, projects, tags, private/workspace visibility, archive + trash
- **Noema AI** — ask grounded questions with citations, a command bar that creates notes/documents/projects/tasks/searches/connections from one input, background agents (research, document drafts, project intelligence), an AI sidebar everywhere
- **Tasks** — lists, board and calendar views, quick add, AI task extraction from raw text, priorities, due dates, assignees, projects
- **Chats** — workspace channels with real-time presence and message fan-out (socket.io service, polling fallback)
- **Docs** — markdown documents with live preview and export
- **Whiteboards** — an object canvas (shapes, text, connectors) for thinking visually
- **Forms** — a form builder with shareable public links and response collection
- **Artifacts** — AI-generated documents, code, and images, refinable in place
- **Graph** — a living knowledge graph with AI-suggested connections
- **Team** — workspaces, roles (owner/admin/member), email invites, activity feed
- **Sign-in** — email + password with a full email-based password reset flow (single-use links, 1-hour expiry)
- **Search** — AI query expansion over the whole workspace, command palette (Ctrl/Cmd+K)
- **Settings** — themes, AI memory and access modes, notifications, password change

## Architecture

```
              ┌───────────────────────────────────────────────┐
 Users ─────▶ │ Netlify — one site, one origin                │
              │                                               │
              │  out/            pre-rendered SPA              │
              │  netlify/       the `api` function:            │
              │  functions/api/  85 REST routes + SSE,         │
              │                 one esbuild bundle             │
              │  /api/*  ──────▶  rewritten to the function    │
              └───────────────────────┬───────────────────────┘
                                 Prisma (engines shipped with the bundle)
                                      │
                              ┌───────▼────────┐
                              │ Supabase         │
                              │ Postgres         │
                              │ + Storage        │
                              └──────────────────┘
```

- **Frontend + Backend — Netlify**: the product is a hash-routed SPA (everything behind `/`), pre-rendered by `npm run build:web` into `out/`, and the entire REST API (85 routes under `src/server/routes/`) deploys as one Netlify Function (`netlify/functions/api/`, built by `scripts/build-api.mjs`). Same origin → auth cookies work, no CORS, no second host.
- **Database — Supabase**: Postgres via Prisma (`npm run db:push:pg` provisions all 35 tables) and Storage for file uploads. The official `@supabase/ssr` client helpers stay wired in `src/utils/supabase/` for the optional Supabase Auth adoption (e.g. re-enabling "Continue with Google" later).
- **First-time Supabase setup (tables + SMTP email delivery): [supabase/SETUP.md](./supabase/SETUP.md).**

**Deployment walkthrough with every click and value: [DEPLOY.md](./DEPLOY.md).**

## Quick start (local dev)

Requirements: Node 20+ (or Bun), a Supabase project (or just use the bundled SQLite for local dev).

```bash
# 1. Install
npm install

# 2. Configure
cp .env.example .env.local
# For plain local dev you can keep DATABASE_URL as the default SQLite file —
# no Supabase needed. See .env.example for every variable.

# 3. Prisma (local dev uses the SQLite mirror schema)
npx prisma generate --schema prisma/schema.sqlite.prisma
npx prisma db push --schema prisma/schema.sqlite.prisma

# 4. Run
npm run dev            # http://localhost:3000
```

Optional local extras:

```bash
npm run build:web       # the Netlify artifact → ./out (same as npm run build)
npm run build:api       # rebuild the Netlify function bundle
npm run db:generate:pg  # regenerate the committed Postgres client (after schema changes)
npm run gen:router      # regenerate src/server/router.ts (after adding API routes)
```

## Repository map

```
├── src/
│   ├── app/                  # the SPA (page.tsx, hash router)
│   ├── server/               # the backend: routes/** (85 handlers), router.ts, netlify-function.ts
│   ├── generated/prisma/     # committed Postgres client + query engines (Lambda x86_64 + arm64)
│   ├── components/noema/      # marketing, auth, app views, shared UI
│   ├── lib/noema/            # API helpers, auth, AI provider layer, ingestion, storage
│   ├── middleware.ts         # Supabase session wiring (documents)
│   └── utils/supabase/       # official Supabase Next.js client helpers
├── prisma/
│   ├── schema.prisma         # canonical PostgreSQL schema (Supabase)
│   └── schema.sqlite.prisma  # local-dev SQLite mirror
├── supabase/
│   ├── schema.sql            # first-time database provisioning (35 tables)
│   └── SETUP.md              # tables + email delivery walkthrough
├── netlify.toml              # deploy config: SPA build + the api function + /api rewrites
├── netlify/functions/api/    # the built API function (index.mjs + Prisma engines) — built by build:api, deployed by Netlify
├── scripts/                  # dev + build orchestration (build-web, build-api, api-server, db scripts)
└── DEPLOY.md                 # the complete deployment walkthrough
```

## Environment variables

See [.env.example](./.env.example) — every variable documented, with the ones that matter in production: `DATABASE_URL` (Supabase pooler — set in the Netlify UI, never committed), `SUPABASE_SERVICE_ROLE_KEY`, `SMTP_*` (password reset + invite emails), and optionally `OPENAI_API_KEY` (any OpenAI-compatible provider unlocks full AI).

## License

All rights reserved by the author.
