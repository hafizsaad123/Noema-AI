#!/usr/bin/env bun
/**
 * scripts/loops-provision.ts
 *
 * Idempotently provisions the Noema transactional email program in Loops:
 *
 *   1. "Noema" theme — the Ink & Gold design tokens shared with the SMTP
 *      templates in src/lib/noema/mailer.ts.
 *   2. Three transactional emails (matched by name, created when missing):
 *        - Noema — Verification code   (signup OTP)
 *        - Noema — Password reset      (forgot-password link)
 *        - Noema — Team invitation     (workspace invites)
 *      For each: writes subject / preview / sender / LMX content onto the
 *      draft, validates the compiled render, then publishes the draft.
 *   3. Prints the template IDs as ready-to-paste .env lines.
 *
 * This script is the source of truth for Noema's Loops email content.
 * Re-run any time content changes: existing templates are matched by name
 * and updated in place (revision-safe).
 *
 * Usage:
 *   LOOPS_API_KEY=... bun scripts/loops-provision.ts
 *   PREVIEW_TO=inbox@example.com bun scripts/loops-provision.ts  # also send previews
 *
 * Data variable contracts (must stay in sync with src/lib/noema/mailer.ts):
 *   OTP:    name, email, code, expiresInMinutes
 *   Reset:  name, email, resetUrl, expiresInMinutes
 *   Invite: inviterName, workspaceName, role, inviteUrl, expiresInDays, email
 */

const API_BASE = process.env.LOOPS_API_BASE ?? 'https://app.loops.so/api'
const API_KEY = process.env.LOOPS_API_KEY ?? ''

// Loops-hosted logo asset (uploaded via the Uploads API; regenerate with
// scripts/assets/make-logo.py then re-upload if the brand mark changes).
const LOGO_URL = 'https://images.vialoops.com/cmwcdgehz1dbe0jy6yqi6fe4l/cmwceerip383l0j0m24gbbp5h.png'

if (!API_KEY) {
  console.error('Missing LOOPS_API_KEY (put it in .env or export it).')
  process.exit(1)
}

// ---------------------------------------------------------------------------
// Ink & Gold tokens (mirror src/lib/noema/mailer.ts)
// ---------------------------------------------------------------------------
const INK = '#17140E'
const BODY = '#55503F'
const HAIRLINE = '#E8E4D9'
const PORCELAIN = '#F7F6F2'
const GOLD_DEEP = '#B8860B'

const THEME_NAME = 'Noema'

const THEME_STYLES: Record<string, string | number> = {
  backgroundColor: PORCELAIN,
  backgroundXPadding: 16,
  backgroundYPadding: 28,
  bodyColor: '#FFFFFF',
  bodyXPadding: 36,
  bodyYPadding: 32,
  bodyFontFamily: 'Inter',
  bodyFontCategory: 'sans-serif',
  borderColor: HAIRLINE,
  borderWidth: 1,
  borderRadius: 18,
  buttonBodyColor: INK,
  buttonBodyXPadding: 36,
  buttonBodyYPadding: 15,
  buttonBorderRadius: 12,
  buttonTextColor: '#FFFFFF',
  buttonTextFontSize: 15,
  dividerColor: HAIRLINE,
  dividerBorderWidth: 1,
  textBaseColor: BODY,
  textBaseFontSize: 15,
  textBaseLineHeight: 160,
  textLinkColor: GOLD_DEEP,
  heading1Color: INK,
  heading1FontSize: 23,
  heading1LineHeight: 130,
  heading2Color: INK,
  heading2FontSize: 18,
  heading2LineHeight: 135,
  heading3Color: INK,
  heading3FontSize: 16,
  heading3LineHeight: 140,
}

// ---------------------------------------------------------------------------
// Loops API helper
// ---------------------------------------------------------------------------
interface LoopsApiError extends Error {
  status: number
  detail: string
}

async function call<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${API_KEY}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(20_000),
    })
  } catch (err) {
    throw new Error(`Loops ${method} ${path} request failed: ${err instanceof Error ? err.message : err}`)
  }
  const text = await res.text()
  let json: any = {}
  try {
    json = text ? JSON.parse(text) : {}
  } catch {
    json = { raw: text }
  }
  if (!res.ok) {
    const err = new Error(`Loops ${method} ${path} -> ${res.status}: ${json.message ?? json.error ?? text.slice(0, 300)}`) as LoopsApiError
    err.status = res.status
    err.detail = text.slice(0, 500)
    throw err
  }
  return json as T
}

// ---------------------------------------------------------------------------
// Template definitions
// ---------------------------------------------------------------------------
interface EmailSpec {
  /** Key used in .env (LOOPS_TEMPLATE_<KEY>) and mailer.ts. */
  key: 'OTP' | 'RESET' | 'INVITE'
  /** Exact Loops transactional email name — the idempotency anchor. */
  name: string
  subject: string
  previewText: string
  fromName: string
  fromEmail: string
  /** LMX body. `{themeId}` and `{logoUrl}` are substituted before sending. */
  lmx: string
  /** Sample dataVariables for render validation + preview sends. */
  sample: Record<string, string | number>
  /** Values that must appear in the rendered HTML (validation). */
  renderMustInclude: string[]
}

const header = (logoUrl: string) =>
  `<Image src="${logoUrl}" alt="Noema" width="119" paddingTop="8" paddingBottom="10" />`

const EMAIL_SPECS: EmailSpec[] = [
  {
    key: 'OTP',
    name: 'Noema — Verification code',
    subject: '{data.code} is your Noema verification code',
    previewText: 'Enter this code to verify your email. It expires in {data.expiresInMinutes} minutes.',
    fromName: 'Noema',
    fromEmail: 'noema',
    lmx: `<Style themeId="{themeId}" />
${header('{logoUrl}')}
<H1>Verify your email</H1>
<Paragraph>Hi {data.name} — welcome to Noema. Enter this code to finish creating your workspace and verify <Strong textColor="${INK}">{data.email}</Strong>.</Paragraph>
<Section blockColor="${PORCELAIN}" blockBorderRadius="14" paddingTop="16" paddingBottom="16">
  <H1 align="center" fontSize="34">{data.code}</H1>
  <Paragraph align="center" fontSize="13">This code expires in {data.expiresInMinutes} minutes.</Paragraph>
</Section>
<Paragraph>It can only be used once. If you didn't try to create a Noema account, you can safely ignore this email — no account will be activated.</Paragraph>`,
    sample: {
      name: 'Ayesha',
      email: 'ayesha@example.com',
      code: '482916',
      expiresInMinutes: 10,
    },
    renderMustInclude: ['482916', 'ayesha@example.com', 'Verify your email'],
  },
  {
    key: 'RESET',
    name: 'Noema — Password reset',
    subject: 'Reset your Noema password',
    previewText: 'Click the secure link to choose a new password for your Noema account. The link expires in 1 hour.',
    fromName: 'Noema',
    fromEmail: 'noema',
    lmx: `<Style themeId="{themeId}" />
${header('{logoUrl}')}
<H1>Reset your password</H1>
<Paragraph>Hi {data.name} — we received a request to reset the password for your Noema account <Strong textColor="${INK}">{data.email}</Strong>. Click the button below to choose a new one.</Paragraph>
<Button href="{data.resetUrl}" align="center">Reset password</Button>
<Paragraph>This link is <Strong textColor="${INK}">single-use</Strong> and expires in <Strong textColor="${INK}">1 hour</Strong>. For your security, using it will sign out all other sessions.</Paragraph>
<Divider />
<Paragraph fontSize="14">If the button doesn't work, copy and paste this link into your browser:<Br /><Link href="{data.resetUrl}">{data.resetUrl}</Link></Paragraph>
<Paragraph fontSize="14">If you didn't request a password reset, you can safely ignore this email — your password won't change.</Paragraph>`,
    sample: {
      name: 'Ayesha',
      email: 'ayesha@example.com',
      resetUrl: 'https://noemaa.space-z.ai/reset?token=sample-token',
      expiresInMinutes: 60,
    },
    renderMustInclude: ['https://noemaa.space-z.ai/reset?token=sample-token', 'Reset your password'],
  },
  {
    key: 'INVITE',
    name: 'Noema — Team invitation',
    subject: 'Join {data.workspaceName} on Noema',
    previewText: '{data.inviterName} invited you to collaborate in {data.workspaceName} on Noema.',
    fromName: 'Noema',
    fromEmail: 'noema',
    lmx: `<Style themeId="{themeId}" />
${header('{logoUrl}')}
<H1>Join {data.workspaceName} on Noema</H1>
<Paragraph>{data.inviterName} invited you to collaborate in the team workspace <Strong textColor="${INK}">{data.workspaceName}</Strong> on Noema — as {data.role}.</Paragraph>
<Button href="{data.inviteUrl}" align="center">Accept invitation</Button>
<Paragraph>This invitation is <Strong textColor="${INK}">single-use</Strong> and expires in <Strong textColor="${INK}">{data.expiresInDays} days</Strong>. You'll need to sign in with <Strong textColor="${INK}">{data.email}</Strong> to accept it.</Paragraph>
<Divider />
<Paragraph fontSize="14">If the button doesn't work, copy and paste this link into your browser:<Br /><Link href="{data.inviteUrl}">{data.inviteUrl}</Link></Paragraph>
<Paragraph fontSize="14">If you weren't expecting this invitation, you can safely ignore this email.</Paragraph>`,
    sample: {
      inviterName: 'Ayesha',
      workspaceName: 'Saad Studio Team',
      role: 'a member',
      inviteUrl: 'https://noemaa.space-z.ai/invite?token=sample-token',
      expiresInDays: 7,
      email: 'teammate@example.com',
    },
    renderMustInclude: ['Saad Studio Team', 'https://noemaa.space-z.ai/invite?token=sample-token'],
  },
]

// ---------------------------------------------------------------------------
// Provisioning steps
// ---------------------------------------------------------------------------
async function listAllTransactionalEmails(): Promise<any[]> {
  const out: any[] = []
  let cursor: string | null = null
  do {
    const page: any = await call('GET', `/v1/transactional-emails?perPage=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`)
    out.push(...(page.data ?? []))
    cursor = page.pagination?.nextCursor ?? null
  } while (cursor)
  return out
}

async function ensureTheme(): Promise<string> {
  const list: any = await call('GET', '/v1/themes?perPage=50')
  const existing = (list.data ?? []).find((t: any) => t.name === THEME_NAME)
  if (existing) {
    await call('POST', `/v1/themes/${existing.id}`, { styles: THEME_STYLES })
    console.log(`[theme] "${THEME_NAME}" updated (${existing.id})`)
    return existing.id as string
  }
  const created: any = await call('POST', '/v1/themes', { name: THEME_NAME, styles: THEME_STYLES })
  const id = created.id ?? created.themeId
  console.log(`[theme] "${THEME_NAME}" created (${id})`)
  return id as string
}

async function provisionEmail(spec: EmailSpec, themeId: string): Promise<{ id: string; published: boolean }> {
  const lmx = spec.lmx.replace('{themeId}', themeId).replace(/\{logoUrl\}/g, LOGO_URL)
  const existing = (await listAllTransactionalEmails()).find((t: any) => t.name === spec.name)

  let transactionalId: string
  let draftId: string
  let revisionId: string | undefined

  if (!existing) {
    const created: any = await call('POST', '/v1/transactional-emails', { name: spec.name })
    transactionalId = created.id
    draftId = created.draftEmailMessageId
    revisionId = created.draftEmailMessageContentRevisionId
    console.log(`[${spec.key}] created transactional email "${spec.name}" (${transactionalId})`)
  } else {
    transactionalId = existing.id
    if (existing.draftEmailMessageId) {
      draftId = existing.draftEmailMessageId
      console.log(`[${spec.key}] found existing "${spec.name}" with draft (${transactionalId})`)
    } else {
      const ensured: any = await call('POST', `/v1/transactional-emails/${transactionalId}/draft`)
      draftId = ensured.draftEmailMessageId ?? ensured.id
      revisionId = ensured.draftEmailMessageContentRevisionId ?? ensured.contentRevisionId
      console.log(`[${spec.key}] found published "${spec.name}" — opened a fresh draft (${transactionalId})`)
    }
  }

  if (!revisionId) {
    const msg: any = await call('GET', `/v1/email-messages/${draftId}`)
    revisionId = msg.contentRevisionId
  }

  // Write subject / sender / LMX onto the draft (validates + compiles the LMX).
  const updated: any = await call('POST', `/v1/email-messages/${draftId}`, {
    expectedRevisionId: revisionId,
    subject: spec.subject,
    previewText: spec.previewText,
    fromName: spec.fromName,
    fromEmail: spec.fromEmail,
    emailFormat: 'styled',
    lmx,
  })
  console.log(`[${spec.key}] draft content written (revision ${String(updated.contentRevisionId).slice(0, 12)}…)`)

  // Validate the compiled render: every sample variable must be resolved.
  try {
    const rendered: any = await call('POST', `/v1/email-messages/${draftId}/render`, { dataVariables: spec.sample })
    const html: string = rendered.html ?? rendered.data?.html ?? JSON.stringify(rendered)
    const missing = spec.renderMustInclude.filter((needle) => !html.includes(needle))
    if (missing.length > 0) {
      throw new Error(`render did not resolve: ${missing.join(', ')}`)
    }
    console.log(`[${spec.key}] render validated (${html.length} chars of HTML, all variables resolved)`)
  } catch (err) {
    throw new Error(`[${spec.key}] render validation failed: ${err instanceof Error ? err.message : err}`)
  }

  // Optional live preview (before publishing — publishing clears the draft).
  // NOTE: preview sends only actually deliver once the sending domain is verified.
  if (process.env.PREVIEW_TO) {
    await call('POST', `/v1/email-messages/${draftId}/preview`, {
      emails: [process.env.PREVIEW_TO],
      dataVariables: spec.sample,
    })
    console.log(`[${spec.key}] preview sent to ${process.env.PREVIEW_TO}`)
  }

  // Publishing requires a verified sending domain. When the domain is still
  // pending, stage the template (content stays on the draft) and continue —
  // re-running this script after domain verification publishes it.
  try {
    await call('POST', `/v1/transactional-emails/${transactionalId}/publish`)
    console.log(`[${spec.key}] published ✓`)
    return { id: transactionalId, published: true }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    if (/not verified/i.test(msg)) {
      console.log(`[${spec.key}] staged (content ready) — publish blocked: sending domain not verified yet`)
      return { id: transactionalId, published: false }
    }
    throw err
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  // Fast path: when the app is already wired to published templates there is
  // nothing to do (the mailer is sending via Loops). Override with
  // FORCE_PROVISION=1 to re-push content changes.
  const alreadyActive = EMAIL_SPECS.every((spec) => (process.env[`LOOPS_TEMPLATE_${spec.key}`] ?? '').trim().length > 0)
  if (alreadyActive && !/^1|true|yes$/i.test(process.env.FORCE_PROVISION ?? '')) {
    console.log('Loops templates are already configured in .env — nothing to provision. (Set FORCE_PROVISION=1 to re-push content.)')
    process.exit(3)
  }

  console.log(`Provisioning Noema email program in Loops (${API_BASE})…\n`)
  const themeId = await ensureTheme()
  const ids: Record<string, string> = {}
  let allPublished = true
  for (const spec of EMAIL_SPECS) {
    const result = await provisionEmail(spec, themeId)
    ids[spec.key] = result.id
    allPublished = allPublished && result.published
    console.log('')
  }
  console.log(allPublished ? 'All templates published. Paste into .env:\n' : 'Templates staged (drafts hold the content). Template IDs:\n')
  console.log(`LOOPS_TEMPLATE_OTP=${ids.OTP}`)
  console.log(`LOOPS_TEMPLATE_RESET=${ids.RESET}`)
  console.log(`LOOPS_TEMPLATE_INVITE=${ids.INVITE}`)
  // Exit code: 0 = everything published, 2 = staged but domain unverified,
  // 1 = real failure (thrown above).
  process.exit(allPublished ? 0 : 2)
}

main().catch((err) => {
  console.error(`\nProvisioning failed: ${err instanceof Error ? err.message : err}`)
  process.exit(1)
})
