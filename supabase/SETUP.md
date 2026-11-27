# Supabase Setup — Noema AI (complete walkthrough)

This guide takes a **brand-new Supabase project** to a fully working Noema AI backend:

1. **Database** — create all 35 tables with one SQL run
2. **Email delivery** — SMTP so app emails (password reset, team invites) actually arrive
3. **Environment variables** — where each value goes

Project used throughout (yours):

| Value | |
|---|---|
| Supabase project URL | `https://rxosoleyvsfqmksegyxy.supabase.co` |
| Publishable (anon) key | `sb_publishable_II2tdUyN5RZ6SukwoD3y5Q_84IoIgFD` |

> **About "Continue with Google":** the Google sign-in option has been removed
> for now. The Supabase Auth wiring (`@supabase/ssr` helpers in
> `src/utils/supabase/`) is kept in the repo, so it can be re-enabled later
> without starting from scratch.

---

## 1. Database — create all tables (one SQL run)

The complete Postgres schema lives in **[`supabase/schema.sql`](./schema.sql)** in this
repository (35 tables: users, sessions, workspaces, knowledge items, tasks, projects,
agents, documents, chat channels, whiteboards, forms, artifacts, activity, audit logs,
integrations, skills, password reset tokens, and more — with all indexes and foreign
keys). It is **idempotent**: safe to run more than once.

**Steps:**

1. Open your Supabase dashboard: <https://supabase.com/dashboard/project/rxosoleyvsfqmksegyxy>
2. In the left sidebar click **SQL Editor** (icon: `>_`).
3. Click **New query** (or `+`).
4. Open `supabase/schema.sql` from the repo, **select all**, **copy**, and **paste** it
   into the editor.
5. Click **Run** (bottom right) — or press `Ctrl/Cmd + Enter`.
6. You should see `Success. No rows returned` within a couple of seconds.
7. Verify: open **Table Editor** — you will see all tables (`User`, `Workspace`,
   `KnowledgeItem`, `Task`, `Message`, …). Done.

> **No RLS policies needed.** Noema only ever touches the database server-side through
> Prisma with the Postgres connection string — the public publishable key alone can't
> read or write anything.
>
> **Already ran an older version of the schema?** Just run this same file again — the
> new password-reset tables are created if missing, and the retired `passwordVault`
> column is dropped automatically.

### Connect the backend (Render) to the database

The API uses **Prisma + a plain Postgres connection** (not the Supabase client):

1. In the Supabase dashboard click **Connect** (top bar, orange button) →
   **Transaction pooler** tab → copy the connection string. It looks like:
   ```
   postgresql://postgres.rxosoleyvsfqmksegyxy:[YOUR-PASSWORD]@aws-0-<region>.pooler.supabase.com:6543/postgres
   ```
2. Replace `[YOUR-PASSWORD]` with your **database password** (Project Settings →
   Database → "Database password" — reset it there if you don't know it).
3. Append the pooler flags so the string ends with:
   ```
   ...?pgbouncer=true&connection_limit=1
   ```
4. Set it on Render as the `DATABASE_URL` environment variable of the API service
   (see [DEPLOY.md](../DEPLOY.md)).

That's the only Supabase value the backend strictly needs. File uploads additionally
use `SUPABASE_SERVICE_ROLE_KEY` (optional, Settings → API keys) — see `.env.example`.

---

## 2. Email delivery — password reset + invites

Noema's app emails (**password reset links** from "Forgot password?", and **team
invitations**) are sent by the backend through its own mailer (Gmail SMTP by default,
Loops optional) — **not** through Supabase's built-in auth email service, so the
Supabase free-tier limit (~3–4 emails/hour) does not apply to them.

On Render → `noema-ai-api` → Environment, set:

| Variable | Value |
|---|---|
| `SMTP_HOST` | `smtp.gmail.com` |
| `SMTP_PORT` | `465` |
| `SMTP_USER` | your Gmail address (e.g. `saad.designs4@gmail.com`) |
| `SMTP_PASSWORD` | a Gmail **App Password** (create one at <https://myaccount.google.com/apppasswords> — the normal account password will NOT work) |
| `EMAIL_FROM` | `Noema AI <saad.designs4@gmail.com>` |

Without SMTP configured, "Forgot password?" answers a clear "email delivery is not
configured" error instead of pretending to send.

### How the reset flow works

1. Sign-in page → **"Forgot password?"** → enter the account email.
2. The API emails a **single-use** link (valid **1 hour**):
   `https://<your-frontend>/#/reset-password?token=<one-time token>`.
3. Opening the link shows "Choose a new password"; setting it signs out all other
   sessions and signs the user straight into the workspace.
4. Rate-limited to 5 requests per 10 minutes per IP; the API never reveals whether an
   email belongs to an account.

### Optional: custom SMTP for Supabase's own auth emails

Supabase itself sends auth emails (signup confirmations, magic links, and its own
password resets) through a **built-in test sender limited to ~3–4 emails per hour**.
Noema doesn't use Supabase Auth today, so this only matters if you re-enable the
Google provider later:

1. Supabase dashboard → **Authentication** → **Emails** → **SMTP Settings**.
2. Toggle **Enable Custom SMTP** and fill in the same Gmail values as above
   (Host `smtp.gmail.com`, Port `465`, your address, the App Password,
   Sender email + name `Noema AI`).
3. **Save**. Recommended: **Authentication → Emails → Rate limits** → max 30/hour,
   60-second minimum interval (protects your Gmail quota).

---

## 3. Environment variables — the full picture

| Variable | Where | Value |
|---|---|---|
| `DATABASE_URL` | Render only | Supabase transaction pooler string (`:6543`, `?pgbouncer=true&connection_limit=1`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Render only (optional) | Settings → API keys → `service_role` — unlocks Supabase Storage uploads |
| `SMTP_*`, `EMAIL_FROM`, `LOOPS_*` | Render only | App transactional email — password reset + invites (see §2) |
| `ALLOWED_ORIGIN` | Render only | Your Netlify origin(s), comma-separated |
| `NEXT_PUBLIC_API_URL` | Netlify (build-time) | Your Render API URL, e.g. `https://noema-ai-api.onrender.com` |
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | optional | Already set in `netlify.toml`; only used by the inert Supabase Auth wiring (`src/utils/supabase/`) kept for a future "Continue with Google" re-enable |

Never commit `.env.local`; service-role and SMTP secrets live only on the servers.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| `User data server could not be verified` | Database password wrong in `DATABASE_URL` — Settings → Database |
| Tables missing / relation does not exist | §1 — run `supabase/schema.sql` in the SQL Editor |
| Reset email never arrives | §2 — use a Gmail **App Password** (not the account password) and check Spam |
| "Email delivery is not configured on this server" | §2 — `SMTP_*` variables not set on the Render API service |
| Reset link says invalid or expired | Links are single-use and live 1 hour — request a fresh one from "Forgot password?" |
