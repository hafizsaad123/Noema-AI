# Deploying Noema AI — the complete walkthrough

The finalized stack:

| Layer | Service | What runs there |
|---|---|---|
| Frontend | **Netlify** (free) | The pre-rendered SPA (`out/`) |
| Backend | **Render** (free) | `noema-ai-api` (the Next.js REST API + SSE) and `noema-ai-chat` (realtime socket.io) |
| Database | **Supabase** (free) | Postgres via Prisma, Storage for uploads |

Why this shape: the frontend is a hash-routed SPA, so Netlify serves it as pure static files (fast, free, no SSR roulette). The API needs long-running AI streams (20-60s+), so it lives on Render where nothing cuts a stream at 10 seconds. Supabase holds all data.

You need: your GitHub repo (this code), a Supabase project (you already have it), a Netlify account, a Render account. Total time: ~30 minutes.

---

## Step 0 — Push this repo to GitHub

If you are reading this on GitHub already, skip ahead.

```bash
git init
git add -A
git commit -m "Noema AI"
git branch -M main
git remote add origin https://github.com/<you>/Noema-AI.git
git push -u origin main
```

---

## Step 1 — Supabase (database): create all tables

1. Open your Supabase dashboard → **SQL Editor** → **New query**.
2. Open `supabase/schema.sql` from this repo, copy **everything**, paste it into the editor, press **Run**.
   - Result: `Success. No rows returned` — all 35 tables + 49 indexes are created.
3. Collect three values you will need later:
   - **Connection string**: dashboard → **Connect** button (top right) → **Transaction pooler** tab → copy the connection string (it contains port `6543`). It looks like:
     ```
     postgresql://postgres.abcdefghijklm:YOUR-PASSWORD@aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres
     ```
     Then append `?pgbouncer=true&connection_limit=1` to the end (required for serverless-safe connections):
     ```
     postgresql://postgres.abcdefghijklm:YOUR-PASSWORD@aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1
     ```
     This final string is your `DATABASE_URL`.
   - **Service role key**: dashboard → **Settings** → **API Keys** → `service_role` (secret). This is `SUPABASE_SERVICE_ROLE_KEY`.
   - Your project URL (`https://xxxx.supabase.co`) and publishable key are already in `netlify.toml` and `render.yaml`.

---

## Step 2 — Render (backend): API + realtime chat

1. Log in to [render.com](https://render.com) → **New** → **Blueprint**.
2. Select this GitHub repository. Render reads `render.yaml` and creates **two** services:
   - `noema-ai-api` — the REST API
   - `noema-ai-chat` — the realtime chat service
3. Render prompts for the `sync: false` values. Fill them in:

   **noema-ai-api**

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | the Step 1 connection string (ending in `?pgbouncer=true&connection_limit=1`) |
   | `SUPABASE_SERVICE_ROLE_KEY` | the Step 1 service role key (enables Supabase Storage uploads) |
   | `ALLOWED_ORIGIN` | leave **empty for now** — you will set it to your Netlify URL in Step 3 (empty defaults to `*`, which works for testing) |
   | `NEXT_PUBLIC_API_URL` | leave **empty for now** — your Render API URL, e.g. `https://noema-ai-api.onrender.com` (used for links inside emails) |
   | `CHAT_SERVICE_URL` | `https://noema-ai-chat.onrender.com` (your chat service URL; exact name shown during setup) |
   | `CHAT_SERVICE_TOKEN` | any random string (e.g. `openssl rand -hex 16`). Use the SAME value on the chat service below |
   | `OPENAI_API_KEY` / `OPENAI_BASE_URL` / `OPENAI_MODEL` | optional now — see Step 4 |
   | `SMTP_*` / `EMAIL_FROM` | recommended now — password reset + team invite emails (see Step 5; without it the API answers a clear "email not configured" error) |

   **noema-ai-chat**

   | Variable | Value |
   |---|---|
   | `ALLOWED_ORIGIN` | leave **empty for now** — your Netlify URL in Step 3 |
   | `NEXT_API_ORIGIN` | `https://noema-ai-api.onrender.com` (the API service URL) |
   | `CHAT_SERVICE_TOKEN` | the SAME random string as above |

4. **Apply** → wait for both deploys to finish (first build takes a few minutes).
5. Verify: open `https://noema-ai-api.onrender.com/api` — you should see:
   ```json
   {"ok":true,"service":"noema-ai-api","time":"..."}
   ```
   And `https://noema-ai-chat.onrender.com/health`:
   ```json
   {"ok":true,"service":"noema-chat-service"}
   ```

> **Free tier note**: free Render services spin down after ~15 minutes idle and take ~1 minute to wake on the next request. Two easy fixes: don't worry (it only delays the first request after a pause), or add a free uptime ping (e.g. cron-job.org) hitting `/api` every 10 minutes.

---

## Step 3 — Netlify (frontend): the SPA

1. Log in to [netlify.com](https://netlify.com) → **Add new site** → **Import an existing project**.
2. Pick GitHub → select this repository.
3. Netlify reads `netlify.toml` automatically (build command `npm run build:web`, publish directory `out`). You do not need to change any build setting.
4. **Deploy the site** (you can leave the API URL empty for this first deploy — you set it right after).
5. Open **Site configuration → Environment variables** and add:

   | Key | Value |
   |---|---|
   | `NEXT_PUBLIC_API_URL` | `https://noema-ai-api.onrender.com` (your Render API URL, no trailing slash) |
   | `NEXT_PUBLIC_REALTIME_URL` | `https://noema-ai-chat.onrender.com` (live chat; or skip to keep polling-only chats) |

6. **Deploys → Trigger deploy** (redeploys with the new values baked in).
7. **Finish the CORS lock** — back on Render, edit the `noema-ai-api` service's environment:
   - `ALLOWED_ORIGIN` = `https://your-site-name.netlify.app` (your Netlify URL, no trailing slash)
   - And on `noema-ai-chat`: `ALLOWED_ORIGIN` = the same Netlify URL.
   - (Optional but recommended.) If you use a custom domain later, update these.
8. Open your Netlify URL → the marketing site loads → **Create your workspace** → sign up → you land in the app.

**That's the full stack live.** Everything works now — knowledge, tasks, chats, docs, whiteboards, forms, graph. Two optional upgrades follow.

---

## Step 4 — Enable full AI (optional, recommended)

Without an AI key the app runs in honest **demo intelligence mode**: it stays fully navigable, tells you exactly what to do, and structured AI features (task extraction, smart suggestions, graph auto-connect) return a clear "AI is not configured" message.

To unlock full intelligence, on Render → `noema-ai-api` → Environment, set:

| Variable | Value |
|---|---|
| `OPENAI_API_KEY` | your key |
| `OPENAI_BASE_URL` | optional — any OpenAI-compatible endpoint (OpenAI `https://api.openai.com/v1`, Groq `https://api.groq.com/openai/v1`, OpenRouter `https://openrouter.ai/api/v1`, …) |
| `OPENAI_MODEL` | optional — defaults to `gpt-4o-mini` |

Any OpenAI-compatible provider works. Save → the service redeploys → ask Noema a real question in the app.

---

## Step 5 — Transactional email (recommended)

Password reset links and team invites send by email. On Render → `noema-ai-api` → Environment, set `SMTP_HOST`, `SMTP_PORT` (465), `SMTP_USER`, `SMTP_PASSWORD` (for Gmail: an app password), and `EMAIL_FROM` (e.g. `Noema AI <you@gmail.com>`). Without SMTP configured, "Forgot password?" and invite flows answer a clear "email is not configured" error instead of silently failing. Full walkthrough (including the optional custom SMTP for Supabase's own auth emails): [supabase/SETUP.md](./supabase/SETUP.md).

---

## Verification checklist

After deploying, run through this once:

- [ ] Netlify URL loads the Noema AI marketing site
- [ ] Sign up works and you land in the workspace
- [ ] "Forgot password?" on the sign-in page sends a reset email, and the link from that email sets a new password and signs you in
- [ ] Create a task; create a note in Knowledge (summary appears after a few seconds when AI is enabled)
- [ ] Ask Noema AI a question — the answer streams in
- [ ] Chats: create a channel, send a message, the connection badge shows "Realtime connected" (with the chat service deployed + `NEXT_PUBLIC_REALTIME_URL` set)
- [ ] Upload a small file in Knowledge → it appears with status Ready; the download button returns the original file
- [ ] `https://noema-ai-api.onrender.com/api` returns `{"ok":true,...}`
- [ ] `https://noema-ai-chat.onrender.com/health` returns `{"ok":true,...}`

## Troubleshooting

| Symptom | Cause → fix |
|---|---|
| Netlify build fails | Check the deploy log — it runs `npm run build:web`; the output must end with `static frontend is ready in ./out` |
| App loads but every action errors "Request failed" | `NEXT_PUBLIC_API_URL` missing/wrong on Netlify (must be the full `https://noema-ai-api.onrender.com`), or the API service is still waking up (free tier cold start — retry after a minute) |
| Browser console shows CORS errors | `ALLOWED_ORIGIN` on Render doesn't match your Netlify URL exactly (protocol + host, no trailing slash) |
| Login works but "Authentication required" on data | You signed in BEFORE setting `NEXT_PUBLIC_API_URL`; sign out and back in (the token is issued per login) |
| AI replies say "demo intelligence mode" | Expected without an `OPENAI_API_KEY` — Step 4 |
| Uploads work but files vanish after a while | `SUPABASE_SERVICE_ROLE_KEY` not set on Render → uploads fell back to the ephemeral local disk |
| Chats show "Live via polling" instead of "Realtime connected" | `NEXT_PUBLIC_REALTIME_URL` not set on Netlify, or the chat service is sleeping (free tier) |
| Render deploy fails at build | Check the log; the build command is `npm install --include=dev && npm run build:api` (needs no env vars except at runtime) |
| "This file could not be stored" on upload | Supabase service role key wrong, or the auto-created `noema-uploads` bucket was made private with different settings — delete the bucket and retry (it is re-created automatically) |

---

## Local development

```bash
npm install
cp .env.example .env.local          # defaults use local SQLite — no Supabase needed
npx prisma generate --schema prisma/schema.sqlite.prisma
npx prisma db push --schema prisma/schema.sqlite.prisma
npm run dev                          # http://localhost:3000
```

The realtime chat service (optional, local):

```bash
cd mini-services/chat-service
bun install && bun run dev           # port 3003
# then set in .env.local:
# NEXT_PUBLIC_REALTIME_URL=/?XTransformPort=3003
```

Two Prisma schemas exist by design: `schema.prisma` (PostgreSQL, canonical — production + `supabase/schema.sql` generation) and `schema.sqlite.prisma` (local dev mirror). When you change one, mirror the change in the other.
