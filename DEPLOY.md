# Deploying Noema AI — the complete walkthrough

The finalized stack:

| Layer | Service | What runs there |
|---|---|---|
| Frontend | **Netlify** (free) | The pre-rendered SPA (`out/`) — https://ainoema.netlify.app |
| Backend | **Neon** (free) | The `api` Neon Function: the full REST API + SSE streams (neon.ts) |
| Database | **Supabase** (free) | Postgres via Prisma, Storage for uploads |

Why this shape: the frontend is a hash-routed SPA, so Netlify serves it as pure static files (fast, free, no SSR roulette). The API is one long-running Neon Function — it sits next to the Neon project, branches with it, and streams for as long as bytes keep flowing (no serverless time caps on AI answers). Supabase holds all data.

You need: your GitHub repo (this code — connected to both Netlify and Neon), a Supabase project (you already have it), a Netlify site (you already have it), the Neon CLI (`npm i -g neon@latest`). Total time: ~20 minutes.

The repo drives both deploys: **Netlify rebuilds the frontend and Neon rebuilds the function automatically on every push.**

---

## Step 0 — Supabase (database): create all tables (one time)

1. Open your Supabase dashboard → **SQL Editor** → **New query**.
2. Open `supabase/schema.sql` from this repo, copy **everything**, paste it into the editor, press **Run**.
   - Result: `Success. No rows returned` — all tables + indexes are created.
3. Collect two values you will need later:
   - **Connection string**: dashboard → **Connect** button (top right) → **Transaction pooler** tab → copy the connection string (port `6543`). It looks like:
     ```
     postgresql://postgres.abcdefghijklm:YOUR-PASSWORD@aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres
     ```
     Append `?pgbouncer=true&connection_limit=1` to the end (required for pooled connections):
     ```
     postgresql://postgres.abcdefghijklm:YOUR-PASSWORD@aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1
     ```
     This final string is your `DATABASE_URL`.
   - **Service role key** (optional): dashboard → **Settings** → **API Keys** → `service_role` (secret). Enables Supabase Storage for knowledge file uploads (`SUPABASE_SERVICE_ROLE_KEY`). Without it, uploads fall back to the function's ephemeral disk.

---

## Step 1 — Neon (backend): deploy the API function

The API is declared in `neon.ts` (function `api`, entry `src/server/neon-function.ts`, custom bundler `neon/bundle-api.mjs`). Deploying from the CLI:

```bash
npm i -g neon@latest      # once
neon login                # once (browser sign-in)

# Set the required secret locally (from Step 0), then deploy:
echo 'DATABASE_URL="postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1"' > .env.local
neon deploy --env .env.local
```

The deploy bundles the entire API (85 routes) into one function together with the linux-arm64 Prisma engine (committed at `src/generated/prisma/`), uploads it, and prints the **invocation URL** — it looks like:

```
https://br-xxxxxxxx-api.compute.<cell>.<region>.aws.neon.tech
```

`neon deploy --wait` waits until the build finishes. Verify: open `<invocation-url>/api` in a browser — you should see `{"ok":true,"service":"noema-ai-api",...}`.

**If your Neon project deploys from GitHub instead** (push-to-deploy): the function code and `neon.ts` are already in the repo, so the function builds on push — set the environment values below in the Neon Console (Project → Functions → environment), then grab the invocation URL from the same page:

| Key | Value | Required |
|---|---|---|
| `DATABASE_URL` | the Supabase pooled connection string (Step 0) | **yes** |
| `ALLOWED_ORIGIN` | `https://ainoema.netlify.app` | no (defaults to it) |
| `NODE_ENV` | `production` | no (defaults to it) |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key | no |
| `SMTP_USER` / `SMTP_PASSWORD` | Gmail + app password (password-reset emails) | no |
| `LOOPS_API_KEY` | loops.so key (email alternative) | no |
| `OPENAI_API_KEY` (+ `OPENAI_BASE_URL`/`OPENAI_MODEL`) | any OpenAI-compatible provider | no |

Keep the invocation URL — Step 2 needs it.

### Email (password reset + invites) — optional but recommended

Password-reset and invite emails go through Gmail SMTP by default (`SMTP_USER` + `SMTP_PASSWORD` — use a Google App Password: https://myaccount.google.com/apppasswords). Loops (loops.so) can take over per email kind (`LOOPS_API_KEY`). Until one of them is configured, the forgot-password endpoint answers a clear 503 "email delivery is not configured" — registration and sign-in work regardless.

### AI — the Neon AI Gateway

`aiGateway: true` is declared in `neon.ts`, so the function gets `NEON_AI_GATEWAY_*` credentials injected automatically and uses them as its OpenAI-compatible provider (`src/lib/noema/ai.ts`). One Neon credential reaches the whole model catalog — no OpenAI account needed. To enable models, add a payment card and buy prepaid AI Gateway credits on the Neon Console **Billing** page (the org stays on the free plan). Until credits are added, AI calls fail with a 403 from the gateway; setting `OPENAI_API_KEY` (any provider) overrides it.

---

## Step 2 — Netlify (frontend): point the SPA at the API

The frontend is already deployed from this repo (build: `npm run build:web` → `out/`). It only needs the API URL:

1. Netlify → your site (**ainoema**) → **Site configuration** → **Environment variables** → **Add a variable**:
   - Key: `NEXT_PUBLIC_API_URL`
   - Value: the Neon invocation URL from Step 1 (exact, `https://…neon.tech`, no trailing slash)
2. **Deploys** → **Trigger deploy** → **Clear cache and deploy site**.

The value is baked at build time, so a redeploy is required after setting it.

---

## Step 3 — verify the live product

1. Open https://ainoema.netlify.app → **Start free** → register a real account.
2. Sign in, complete onboarding, add a note.
3. Ask Noema AI something — answers stream and cite sources.

If sign-in says "Request failed": `NEXT_PUBLIC_API_URL` is wrong or the function env is missing `DATABASE_URL`. `https://<function-url>/api` in a browser should answer `{"ok":true,...}` — if it does and the SPA still fails, redo Step 2.

---

## Local development

```bash
npm install
npm run db:generate        # SQLite Prisma client (local db/custom.db)
npm run db:push            # create local tables
npm run dev
```

`npm run dev` (scripts/dev.mjs) starts **both** pieces of the stack:

- the **API as the same Neon Function** via `neon dev` on port 8787 (hot reload, local SQLite through `.env`),
- the **Next dev server** on port 3000, which serves the SPA and proxies `/api/*` to the function (next.config.ts rewrites).

So local dev runs the exact API code that deploys to Neon — no drift.

Other useful scripts: `npm run build` (the static frontend build, what Netlify runs), `npm run gen:router` (regenerate `src/server/router.ts` after adding/moving API routes under `src/server/routes/`), `npm run db:generate:pg` (regenerate the committed Postgres client after schema changes — then commit the result, including the engine binary).

---

## Architecture notes

- **One API, one implementation.** All REST handlers live under `src/server/routes/**/route.ts` (plain `(Request, { params }) => Response` functions). `src/server/router.ts` dispatches them with CORS, sessions and path params; `src/server/neon-function.ts` is the Neon entry. The Next server never serves the API anymore.
- **Sessions** are DB-backed rows + scrypt hashes (tables `Session`, `User` on Supabase). Cross-origin (Netlify → Neon) the SPA carries a Bearer token (localStorage); same-origin/local also sets an httpOnly cookie.
- **The Neon Function** runs linux-arm64; `neon/bundle-api.mjs` bundles the API with esbuild and stages the arm64 Prisma query engine (committed at `src/generated/prisma/`) next to the bundle. `src/server/engine-path.ts` points `PRISMA_QUERY_ENGINE_LIBRARY` at it before Prisma loads.
- **Chat** falls back to polling over the REST API by default (no extra service). Realtime chat via socket.io can be added later as a second Neon Function.
- **Neon Auth / Realtime are intentionally not enabled**: identity lives in Noema's own tables on Supabase, and Realtime requires Neon Postgres.
