# Supabase Setup — Noema AI (complete walkthrough)

This guide takes a **brand-new Supabase project** to a fully working Noema AI backend:

1. **Database** — create all 35 tables with one SQL run
2. **Google sign-in** — "Continue with Google" via Supabase Auth
3. **Email delivery** — SMTP so Supabase auth emails actually arrive
4. **Environment variables** — where each value goes

Project used throughout (yours):

| Value | |
|---|---|
| Supabase project URL | `https://rxosoleyvsfqmksegyxy.supabase.co` |
| Publishable (anon) key | `sb_publishable_II2tdUyN5RZ6SukwoD3y5Q_84IoIgFD` |

---

## 1. Database — create all tables (one SQL run)

The complete Postgres schema lives in **[`supabase/schema.sql`](./schema.sql)** in this
repository (35 tables: users, sessions, workspaces, knowledge items, tasks, projects,
agents, documents, chat channels, whiteboards, forms, artifacts, activity, audit logs,
integrations, skills, and more — with all indexes and foreign keys). It is **idempotent**:
safe to run more than once.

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

## 2. Google sign-in — "Continue with Google" via Supabase

Noema's sign-in / sign-up pages have a **Continue with Google** button. The flow runs
through Supabase Auth (OAuth 2.0 + PKCE) and is bridged into a normal Noema session
(`src/app/api/auth/google/route.ts` verifies every token server-side).

You need a Google Cloud OAuth client once. Total time: ~10 minutes.

### 2.1 Create the Google OAuth client

1. Go to <https://console.cloud.google.com/> and sign in with any Google account.
2. Top bar → project dropdown → **New project**:
   - Name: `Noema AI` → **Create**. Wait for it to finish, then select it.
3. Left menu (☰) → **APIs & Services** → **OAuth consent screen**:
   - User type: **External** → **Create**
   - App name: `Noema AI`, user support email: your email → **Next**
   - Audience: skip ("External" default is fine) → **Next**
   - Contact information: your email → **Next**
   - Finish → **Back to dashboard**
   - While testing, add your Google test users under **Audience → Test users**
     (any account you'll sign in with). You can push the app to *In production*
     later from this same screen to remove the tester cap.
4. Left menu → **APIs & Services** → **Credentials** → **+ Create credentials** →
   **OAuth client ID**:
   - Application type: **Web application**
   - Name: `Noema AI — Supabase`
   - **Authorized redirect URIs** → **Add URI** and paste **exactly**:
     ```
     https://rxosoleyvsfqmksegyxy.supabase.co/auth/v1/callback
     ```
   - **Create**
5. Copy the **Client ID** (`...apps.googleusercontent.com`) and the
   **Client secret** — you'll paste both into Supabase next.

### 2.2 Enable Google in Supabase

1. Supabase dashboard → **Authentication** → **Sign In / Providers** (older UI:
   Authentication → Providers).
2. Click **Google** → toggle **Enable**.
3. Paste the **Client ID** and **Client Secret** from step 2.1.5.
4. **Save**.

Google sign-in is now live for your project.

### 2.3 Allow your frontend origin as a redirect URL

The browser flow returns to the site that started it, so every origin that runs the
frontend must be allow-listed:

1. Supabase dashboard → **Authentication** → **URL Configuration**.
2. **Site URL** — your production frontend, e.g. `https://noema-ai.netlify.app`
   (or your custom domain).
3. **Redirect URLs** → **Add URL** for each place you'll open the app:
   - `https://your-site.netlify.app/`
   - `https://your-custom-domain.com/`
   - `http://localhost:3000/` (local dev)
4. **Save**.

**How it works after setup:** pressing the button sends the browser to Google → back
to Supabase → back to `https://<your-origin>/?code=<one-time-code>` → the SPA exchanges
the code, calls `/api/auth/google`, and the user is signed into Noema. New users get
a personal workspace automatically; existing users (same email) are linked on first
Google sign-in.

---

## 3. Email delivery — SMTP setup

Supabase sends its own auth emails (signup confirmations, magic links, password
resets, invitations). Out of the box it uses a **built-in test sender** limited to
**~3–4 emails per hour** — fine to start, not fine for production. The fix is a
custom SMTP server; Noema's app-emails (invites/OTP) already run through Gmail SMTP,
so we reuse the same credentials for Supabase.

> Your Gmail app password is already in `.env.local` / Render as
> `SMTP_PASSWORD` (account: `saad.designs4@gmail.com`). Use the same value below.

### 3.1 Enable custom SMTP in Supabase

1. Supabase dashboard → **Authentication** → **Emails** → **SMTP Settings**
   (older UI: Authentication → Email Templates → SMTP Settings).
2. Toggle **Enable Custom SMTP**.
3. Fill in (Gmail):
   - **Host**: `smtp.gmail.com`
   - **Port number**: `465`
   - **Username**: `saad.designs4@gmail.com`
   - **Password**: your Gmail **App Password** (the one in `.env.local` /
     Render's `SMTP_PASSWORD`; create another at
     <https://myaccount.google.com/apppasswords> if needed)
   - **Sender email**: `saad.designs4@gmail.com`
   - **Sender name**: `Noema AI`
4. **Save**. Send yourself the test email if the dashboard offers one.

### 3.2 Recommended auth settings (same area)

- **Authentication → Emails → Rate limits**: maximum 30 per hour, minimum interval
  60 seconds — protects your Gmail quota.
- **Confirm email**: keep **OFF**. Google accounts are already verified, Noema
  provisions accounts instantly by design, and Noema's own invite/OTP emails run
  through the app's mailer (Loops/Gmail), not Supabase.
- **Email templates** (Authentication → Emails → templates): tweak copy if you like;
  defaults are fine.

---

## 4. Environment variables — the full picture

| Variable | Where | Value |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Netlify + Render + `.env.local` | `https://rxosoleyvsfqmksegyxy.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Netlify + Render + `.env.local` | `sb_publishable_II2tdUyN5RZ6SukwoD3y5Q_84IoIgFD` |
| `DATABASE_URL` | Render only | Supabase transaction pooler string (`:6543`, `?pgbouncer=true&connection_limit=1`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Render only (optional) | Settings → API keys → `service_role` — unlocks Supabase Storage uploads |
| `SMTP_*`, `EMAIL_FROM`, `LOOPS_*` | Render only | App transactional email (see `.env.example`) |
| `ALLOWED_ORIGIN` | Render only | Your Netlify origin(s), comma-separated |
| `NEXT_PUBLIC_API_URL` | Netlify (build-time) | Your Render API URL, e.g. `https://noema-ai-api.onrender.com` |

Never commit `.env.local`; service-role and SMTP secrets live only on the servers.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| "Google sign-in is not enabled on this project yet" | §2.2 — provider toggle not saved, or wrong project |
| After Google you land on the home page signed-out | §2.3 — the frontend origin is missing from Redirect URLs |
| `redirect_uri_mismatch` at Google | §2.1.4 — the Supabase callback URL must be *exactly* `https://rxosoleyvsfqmksegyxy.supabase.co/auth/v1/callback` |
| Auth emails never arrive | §3.1 — use an App Password (not the account password) and check Spam |
| `User data server could not be verified` | Database password wrong in `DATABASE_URL` — Settings → Database |
| Tables missing / relation does not exist | §1 — run `supabase/schema.sql` in the SQL Editor |
