# Deploying Noema AI — the complete walkthrough

The finalized stack:

| Layer | Service | What runs there |
|---|---|---|
| Frontend + Backend | **Netlify** (free) | The pre-rendered SPA (`out/`) **and** the API as one Netlify Function (`netlify/functions/api/`) — https://ainoema.netlify.app |
| Database | **Supabase** (free) | Postgres via Prisma, Storage for uploads |

Why this shape: one site, one origin. The SPA and the API live on the same Netlify site, so `/api/*` is served by the function on the exact same domain — auth cookies just work, there is no CORS, no second host to keep warm, and nothing to wire between services. Supabase holds all data. Push to GitHub → Netlify rebuilds both the SPA and the function automatically.

You need: your GitHub repo (this code — connected to Netlify), a Supabase project (you already have it). The only value you must add by hand is `DATABASE_URL` (it contains your database password — it must never be committed). Total time: ~10 minutes.

---

## Step 0 — Netlify (frontend + API): already done by this repo

The site is already connected to the GitHub repo. Every push rebuilds:

- `npm run build:web` → the pre-rendered SPA into `out/`
- `npm run build:api` → the entire REST API (85 routes + SSE) as
  `netlify/functions/api/index.mjs`, with the Prisma engines staged next to it

`netlify.toml` rewrites `/api/*` to the function and `/api` answers a health
check: `{"ok":true,"service":"noema-ai-api"}`. Nothing to configure here.

## Step 1 — Supabase (database): create all tables (one time)

1. Supabase dashboard → your project → **Connect** (top right) → **Transaction pooler** tab → copy the connection string. It looks like:
   ```
   postgresql://postgres.rxosoleyvsfqmksegyxy:[YOUR-PASSWORD]@aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres
   ```
2. Append the pooling parameters (required for serverless connections):
   ```
   postgresql://postgres.rxosoleyvsfqmksegyxy:[YOUR-PASSWORD]@aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1
   ```
   This final string is your `DATABASE_URL`. (If you forgot the password: dashboard → **Settings → Database → Reset database password**.)
3. Create the tables — either way works:
   - **Option A (CLI, recommended)**: put the `DATABASE_URL` string into `.env` in this repo, then run:
     ```bash
     npm run db:push:pg
     ```
     (The script automatically uses the session pooler on port 5432 for the DDL — DDL must not go through the transaction pooler.)
   - **Option B (dashboard)**: open the **SQL Editor** → **New query**, paste all of `supabase/schema.sql` from this repo, press **Run**.

## Step 2 — Netlify: set DATABASE_URL (the one manual step)

1. Netlify → your site (**ainoema**) → **Site configuration → Environment variables → Add a variable**:
   - Key: `DATABASE_URL`
   - Value: the full pooler string from Step 1 (with `?pgbouncer=true&connection_limit=1`)
   - Scopes: leave **All scopes** (the function reads it at runtime)
2. **Deploys → Trigger deploy → Clear cache and deploy site**.

Until this is set, every API call answers a clear 503 with these exact
instructions — never a silent "Request failed" again.

### Optional environment variables (same place)

| Key | What it enables |
|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase **Storage** for knowledge file uploads (Settings → API Keys). Without it, uploads fall back to the function's ephemeral disk. |
| `SMTP_USER` / `SMTP_PASSWORD` | Password-reset + invite emails via Gmail SMTP (use a Google App Password: https://myaccount.google.com/apppasswords) |
| `LOOPS_API_KEY` | loops.so email alternative |
| `OPENAI_API_KEY` (+ `OPENAI_BASE_URL` / `OPENAI_MODEL`) | Any OpenAI-compatible AI provider for the AI features |

## Step 3 — keep existing local data (zero data loss)

If you have local data in `db/custom.db` (accounts, notes, everything from
local development), copy it into Supabase — every row of every table, ids
included:

```bash
# .env still holds DATABASE_URL pointing at Supabase for these two commands
npm run db:push:pg               # if you did Option B in Step 1, skip
npm run db:migrate-to-supabase
```

The migration is read-only on the SQLite side and refuses to run if the
Supabase database already has users (safety against double-import) — pass
`--force` to merge instead.

## Step 4 — verify the live product

1. Open https://ainoema.netlify.app → **Start free** → register a real account.
2. Sign in, complete onboarding, add a note.
3. `https://ainoema.netlify.app/api` in a browser tab should show `{"ok":true,...}`.

If a form says "Database is not connected": `DATABASE_URL` is missing/wrong on
Netlify — redo Step 2. If it says `can't reach database server`: the password
in the string is wrong.

---

## Local development

```bash
npm install
npm run db:generate        # SQLite Prisma client (local db/custom.db)
npm run db:push            # create local tables
npm run dev
```

`npm run dev` (scripts/dev.mjs) starts both pieces of the stack:

- the **API as the exact production bundle** (build:api → api-server.mjs) on port 8787, running against local SQLite through `.env`,
- the **Next dev server** on port 3000, which serves the SPA and rewrites `/api/*` to the API server.

So local dev runs the byte-identical API code that Netlify deploys — no drift.

Other useful scripts: `npm run build` (the static frontend build), `npm run build:api` (rebuild the function bundle), `npm run gen:router` (regenerate `src/server/router.ts` after adding/moving API routes under `src/server/routes/`), `npm run db:generate:pg` (regenerate the committed Postgres client after schema changes — then commit the result, including the engine binaries).

## Architecture notes

- **One API, one implementation.** All REST handlers live under `src/server/routes/**/route.ts` (plain `(Request, { params }) => Response` functions). `src/server/router.ts` dispatches them with CORS, sessions and path params; `src/server/netlify-function.ts` is the Netlify entry. The Next server never serves the API.
- **Sessions** are DB-backed rows + scrypt hashes (tables `Session`, `User` on Supabase). Same-origin on Netlify: the browser gets an httpOnly cookie (10-year sliding sessions — users stay signed in) and the SPA also carries a Bearer token; either works.
- **The Netlify Function** runs on AWS Lambda (x86_64). `scripts/build-api.mjs` bundles the API with esbuild and stages the Prisma query engines (committed at `src/generated/prisma/`) next to the bundle; `src/server/engine-path.ts` picks the engine matching the running OS at boot (debian/rhel for Lambda, arm64 for the local dev box).
- **Chat** falls back to polling over the REST API by default (no extra service). Realtime chat via socket.io can be added later as a second function.
- **Supabase Auth is intentionally not enabled**: identity lives in Noema's own tables on Supabase (email + password, scrypt-hashed), which the API controls end-to-end.
