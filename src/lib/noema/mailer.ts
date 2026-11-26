// NOEMA transactional email — provider layer.
//
// Two interchangeable providers behind one interface:
//   1. Loops (loops.so) — when LOOPS_API_KEY + the per-kind template ID are
//      configured. Content lives as templates in the Loops editor; we pass
//      data variables. See src/lib/noema/loops.ts.
//   2. Gmail SMTP via nodemailer — the default. Templates follow the v4
//      "Ink & Gold" system: warm porcelain canvas, white card with hairline
//      border, gold topline, ink typography. All markup is table-based with
//      inline styles for email-client compatibility.
// Server-side only.
import nodemailer from 'nodemailer'
import { isLoopsConfigured, loopsHandles, loopsTemplateId, sendLoopsTransactional } from './loops'

// ---------------------------------------------------------------------------
// Transport
// ---------------------------------------------------------------------------

const HOST = process.env.SMTP_HOST ?? 'smtp.gmail.com'
const PORT = Number(process.env.SMTP_PORT ?? 465)
const USER = process.env.SMTP_USER ?? ''
const PASSWORD = process.env.SMTP_PASSWORD ?? ''
const FROM = process.env.EMAIL_FROM ?? (USER ? `Noema AI <${USER}>` : '')

function isSmtpConfigured(): boolean {
  return Boolean(USER && PASSWORD)
}

export function isEmailConfigured(): boolean {
  // Either provider being ready counts — Loops takes priority per email kind.
  return isLoopsConfigured() || isSmtpConfigured()
}

// Per-send connections with explicit timeouts. Pooled connections can go
// stale (Gmail drops idle sockets) and hang or fail sends unpredictably;
// at this volume a fresh connection per email is far more reliable.
const transporter = nodemailer.createTransport({
  host: HOST,
  port: PORT,
  secure: PORT === 465,
  auth: USER ? { user: USER, pass: PASSWORD } : undefined,
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  socketTimeout: 30_000,
})

export class EmailError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EmailError'
  }
}

export interface MailPayload {
  to: string
  subject: string
  html: string
  text: string
}

/** Send an email. Throws EmailError when mail is not configured or delivery fails. */
export async function sendMail({ to, subject, html, text }: MailPayload): Promise<void> {
  if (!isEmailConfigured()) {
    console.error('[noema-mail] SMTP credentials are not configured')
    throw new EmailError('Email delivery is not configured on this server.')
  }
  try {
    await transporter.sendMail({ from: FROM, to, subject, html, text })
  } catch (err) {
    console.error('[noema-mail] send failed:', err)
    throw new EmailError('We could not send the email right now. Please try again.')
  }
}

/** Resolve the public origin of the app from an incoming request (behind the gateway). */
export function baseUrlFrom(req: Request): string {
  const origin = req.headers.get('origin')
  if (origin) return origin.replace(/\/$/, '')
  const fwdHost = req.headers.get('x-forwarded-host') ?? req.headers.get('host')
  const fwdProto = req.headers.get('x-forwarded-proto') ?? 'https'
  if (fwdHost) return `${fwdProto}://${fwdHost}`.replace(/\/$/, '')
  try {
    return new URL(req.url).origin
  } catch {
    return 'http://localhost:3000'
  }
}

// ---------------------------------------------------------------------------
// Template helpers — Ink & Gold tokens
// ---------------------------------------------------------------------------

const INK = '#17140E' // primary text / buttons
const BODY = '#55503F' // warm secondary text
const MUTED = '#77715F'
const FAINT = '#8A8471'
const HAIRLINE = '#E8E4D9'
const PORCELAIN = '#F7F6F2'
const GOLD = '#FFD23F'
const GOLD_DEEP = '#B8860B'

const FONT = `'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif`

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function firstName(name: string | null | undefined): string {
  const first = (name ?? '').trim().split(/\s+/)[0] ?? ''
  return first
}

/** Gold squircle tile with ink "N" + wordmark — email-safe (no SVG). */
function logoBlock(): string {
  return `
  <table role="presentation" cellpadding="0" cellspacing="0" border="0">
    <tr>
      <td width="38" height="38" style="background:${GOLD};border-radius:11px;text-align:center;vertical-align:middle;font-family:${FONT};font-size:20px;font-weight:800;color:${INK};line-height:38px;">N</td>
      <td style="padding-left:11px;font-family:${FONT};font-size:17px;font-weight:700;color:${INK};letter-spacing:-0.02em;vertical-align:middle;">Noema AI</td>
    </tr>
  </table>`
}

interface ShellOptions {
  preheader: string
  heading: string
  bodyHtml: string // rendered inside the card, after the heading
}

/** The shared porcelain-canvas + white-card shell. */
function emailShell({ preheader, heading, bodyHtml }: ShellOptions): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escapeHtml(heading)}</title>
</head>
<body style="margin:0;padding:0;background:${PORCELAIN};font-family:${FONT};">
  <div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${escapeHtml(preheader)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${PORCELAIN};">
    <tr>
      <td align="center" style="padding:36px 16px 44px 16px;">

        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#FFFFFF;border:1px solid ${HAIRLINE};border-radius:18px;overflow:hidden;">
          <!-- Gold topline -->
          <tr><td style="height:4px;background:${GOLD};font-size:0;line-height:4px;">&nbsp;</td></tr>

          <tr>
            <td style="padding:40px 44px 20px 44px;">
              ${logoBlock()}
            </td>
          </tr>

          <tr>
            <td style="padding:26px 44px 8px 44px;">
              <h1 style="margin:0;font-family:${FONT};font-size:23px;line-height:30px;font-weight:700;color:${INK};letter-spacing:-0.015em;">${escapeHtml(heading)}</h1>
            </td>
          </tr>

          <tr>
            <td style="padding:14px 44px 0 44px;font-family:${FONT};font-size:15px;line-height:25px;color:${BODY};">
              ${bodyHtml}
            </td>
          </tr>

          <tr>
            <td style="padding:34px 44px 38px 44px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr><td style="border-top:1px solid ${HAIRLINE};font-size:0;line-height:1px;">&nbsp;</td></tr>
                <tr>
                  <td style="padding-top:20px;font-family:${FONT};font-size:12px;line-height:19px;color:${FAINT};">
                    <span style="font-weight:600;color:${MUTED};">Noema AI</span> — Intelligence for everything you know.<br>
                    &copy; ${new Date().getFullYear()} Noema AI. All rights reserved.
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>

        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
          <tr>
            <td align="center" style="padding-top:20px;font-family:${FONT};font-size:11px;line-height:17px;color:${FAINT};">
              This is an automated security email — please do not reply.
            </td>
          </tr>
        </table>

      </td>
    </tr>
  </table>
</body>
</html>`
}

// ---------------------------------------------------------------------------
// OTP verification email
// ---------------------------------------------------------------------------

export interface OtpEmailOptions {
  name: string | null
  email: string
  code: string
  expiresInMinutes: number
}

function digitBoxes(code: string): string {
  const digits = code
    .split('')
    .map(
      (d) =>
        `<div style="display:inline-block;width:44px;height:54px;margin:0 4px;background:${PORCELAIN};border:1px solid ${HAIRLINE};border-radius:12px;text-align:center;font-family:${FONT};font-size:25px;font-weight:700;color:${INK};line-height:52px;letter-spacing:0;">${escapeHtml(d)}</div>`
    )
    .join('')
  return `<div style="text-align:center;padding:8px 0 4px 0;">${digits}</div>`
}

export function renderOtpEmail({ name, email, code, expiresInMinutes }: OtpEmailOptions): MailPayload {
  const who = firstName(name)
  const greeting = who ? `Hi ${escapeHtml(who)} —` : 'Hello —'
  const heading = 'Verify your email'
  const bodyHtml = `
    <p style="margin:0 0 18px 0;">${greeting} welcome to Noema AI. Enter this code to finish creating your workspace and verify <strong style="color:${INK};font-weight:600;">${escapeHtml(email)}</strong>.</p>

    ${digitBoxes(code)}

    <p style="margin:18px 0 0 0;">This code expires in <strong style="color:${INK};font-weight:600;">${expiresInMinutes} minutes</strong> and can only be used once.</p>

    <p style="margin:14px 0 0 0;color:${MUTED};">If you didn't try to create a Noema AI account, you can safely ignore this email — no account will be activated.</p>
  `
  return {
    to: email,
    subject: `${code} is your Noema AI verification code`,
    html: emailShell({
      preheader: `${code} is your Noema AI verification code. It expires in ${expiresInMinutes} minutes.`,
      heading,
      bodyHtml,
    }),
    text: [
      `${heading}`,
      '',
      `${greeting} welcome to Noema AI.`,
      `Enter this code to verify ${email}:`,
      '',
      `    ${code}`,
      '',
      `This code expires in ${expiresInMinutes} minutes and can only be used once.`,
      '',
      `If you didn't try to create a Noema AI account, you can safely ignore this email.`,
      '',
      '— Noema AI, intelligence for everything you know',
    ].join('\n'),
  }
}

// ---------------------------------------------------------------------------
// Password reset email
// ---------------------------------------------------------------------------

export interface ResetEmailOptions {
  name: string | null
  email: string
  resetUrl: string
  expiresInMinutes: number
}

export function renderResetEmail({ name, email, resetUrl }: ResetEmailOptions): MailPayload {
  const who = firstName(name)
  const greeting = who ? `Hi ${escapeHtml(who)} —` : 'Hello —'
  const heading = 'Reset your password'
  const safeUrl = escapeHtml(resetUrl)
  const bodyHtml = `
    <p style="margin:0 0 22px 0;">${greeting} we received a request to reset the password for your Noema AI account <strong style="color:${INK};font-weight:600;">${escapeHtml(email)}</strong>. Click the button below to choose a new one.</p>

    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 26px 0;">
      <tr>
        <td align="center" style="border-radius:12px;background:${INK};">
          <a href="${safeUrl}" style="display:inline-block;padding:15px 36px;font-family:${FONT};font-size:15px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:12px;">Reset password</a>
        </td>
      </tr>
    </table>

    <p style="margin:0 0 14px 0;">This link is <strong style="color:${INK};font-weight:600;">single-use</strong> and expires in <strong style="color:${INK};font-weight:600;">1 hour</strong>. For your security, using it will sign out all other sessions.</p>

    <p style="margin:0 0 14px 0;color:${MUTED};">If the button doesn't work, copy and paste this link into your browser:</p>
    <p style="margin:0 0 18px 0;"><a href="${safeUrl}" style="color:${GOLD_DEEP};word-break:break-all;text-decoration:underline;">${safeUrl}</a></p>

    <p style="margin:0;color:${MUTED};">If you didn't request a password reset, you can safely ignore this email — your password won't change.</p>
  `
  return {
    to: email,
    subject: 'Reset your Noema AI password',
    html: emailShell({
      preheader: 'Click the secure link to choose a new password for your Noema AI account. The link expires in 1 hour.',
      heading,
      bodyHtml,
    }),
    text: [
      `${heading}`,
      '',
      `${greeting} we received a request to reset the password for your Noema AI account (${email}).`,
      '',
      'Open this single-use link to choose a new password (expires in 1 hour):',
      '',
      resetUrl,
      '',
      'If you didn\'t request a password reset, you can safely ignore this email.',
      '',
      '— Noema AI, intelligence for everything you know',
    ].join('\n'),
  }
}

// ---------------------------------------------------------------------------
// Team invitation email
// ---------------------------------------------------------------------------

export interface InviteEmailOptions {
  to: string
  inviterName: string | null
  workspaceName: string
  role: string
  inviteUrl: string
  expiresInDays: number
}

function escapeRole(role: string): string {
  return escapeHtml(role)
}

export function renderInviteEmail({
  to,
  inviterName,
  workspaceName,
  role,
  inviteUrl,
}: InviteEmailOptions): MailPayload {
  const who = firstName(inviterName)
  const fromLine = who ? `${escapeHtml(who)} invited you` : 'You’ve been invited'
  const heading = `Join ${escapeHtml(workspaceName)} on Noema AI`
  const safeUrl = escapeHtml(inviteUrl)
  const bodyHtml = `
    <p style="margin:0 0 22px 0;">${fromLine} to collaborate in the team workspace <strong style="color:${INK};font-weight:600;">${escapeHtml(workspaceName)}</strong> on Noema AI — as ${escapeRole(role) === 'admin' ? 'an administrator' : 'a member'}.</p>

    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 26px 0;">
      <tr>
        <td align="center" style="border-radius:12px;background:${INK};">
          <a href="${safeUrl}" style="display:inline-block;padding:15px 36px;font-family:${FONT};font-size:15px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:12px;">Accept invitation</a>
        </td>
      </tr>
    </table>

    <p style="margin:0 0 14px 0;">This invitation is <strong style="color:${INK};font-weight:600;">single-use</strong> and expires in <strong style="color:${INK};font-weight:600;">7 days</strong>. You’ll need to sign in with <strong style="color:${INK};font-weight:600;">${escapeHtml(to)}</strong> to accept it.</p>

    <p style="margin:0 0 14px 0;color:${MUTED};">If the button doesn't work, copy and paste this link into your browser:</p>
    <p style="margin:0 0 18px 0;"><a href="${safeUrl}" style="color:${GOLD_DEEP};word-break:break-all;text-decoration:underline;">${safeUrl}</a></p>

    <p style="margin:0;color:${MUTED};">If you weren't expecting this invitation, you can safely ignore this email.</p>
  `
  return {
    to,
    subject: `Join ${workspaceName} on Noema AI`,
    html: emailShell({
      preheader: `${inviterName ?? 'A teammate'} invited you to collaborate in ${workspaceName} on Noema AI. The invitation expires in 7 days.`,
      heading,
      bodyHtml,
    }),
    text: [
      `${heading}`,
      '',
      `${fromLine} to collaborate in the team workspace "${workspaceName}" on Noema AI, as ${role}.`,
      '',
      'Open this single-use link to accept (expires in 7 days):',
      '',
      inviteUrl,
      '',
      `You'll need to sign in with ${to} to accept it.`,
      '',
      "If you weren't expecting this invitation, you can safely ignore this email.",
      '',
      '— Noema AI, intelligence for everything you know',
    ].join('\n'),
  }
}

// ---------------------------------------------------------------------------
// High-level senders — Loops first (when configured for the kind), SMTP fallback
// ---------------------------------------------------------------------------

export async function sendOtpEmail(opts: OtpEmailOptions): Promise<void> {
  if (loopsHandles('otp')) {
    try {
      await sendLoopsTransactional({
        to: opts.email,
        kind: 'otp',
        templateId: loopsTemplateId('otp')!,
        dataVariables: {
          // Never empty — the Loops template greets with "Hi {data.name}".
          name: opts.name?.trim() || 'there',
          email: opts.email,
          code: opts.code,
          expiresInMinutes: opts.expiresInMinutes,
        },
      })
      return
    } catch (err) {
      // Keep signups working even while Loops is misconfigured — fall back
      // to SMTP when it's available, but log loudly so it gets fixed.
      if (!isSmtpConfigured()) throw err
      console.error('[noema-mail] Loops OTP send failed — falling back to SMTP:', err)
    }
  } else if (isLoopsConfigured()) {
    console.warn('[noema-mail] LOOPS_API_KEY is set but LOOPS_TEMPLATE_OTP is missing — Loops is staged but not published yet (see scripts/loops-provision.ts). Sending this OTP over SMTP instead.')
  }
  await sendMail(renderOtpEmail(opts))
}

export async function sendResetEmail(opts: ResetEmailOptions): Promise<void> {
  if (loopsHandles('reset')) {
    try {
      await sendLoopsTransactional({
        to: opts.email,
        kind: 'reset',
        templateId: loopsTemplateId('reset')!,
        dataVariables: {
          name: opts.name?.trim() || 'there',
          email: opts.email,
          resetUrl: opts.resetUrl,
          expiresInMinutes: opts.expiresInMinutes,
        },
      })
      return
    } catch (err) {
      if (!isSmtpConfigured()) throw err
      console.error('[noema-mail] Loops reset send failed — falling back to SMTP:', err)
    }
  } else if (isLoopsConfigured()) {
    console.warn('[noema-mail] LOOPS_API_KEY is set but LOOPS_TEMPLATE_RESET is missing — Loops is staged but not published yet (see scripts/loops-provision.ts). Sending this reset email over SMTP instead.')
  }
  await sendMail(renderResetEmail(opts))
}

export async function sendInviteEmail(opts: InviteEmailOptions): Promise<void> {
  if (loopsHandles('invite')) {
    try {
      await sendLoopsTransactional({
        to: opts.to,
        kind: 'invite',
        templateId: loopsTemplateId('invite')!,
        dataVariables: {
          inviterName: opts.inviterName?.trim() || 'A teammate',
          workspaceName: opts.workspaceName,
          // The template reads "…as {data.role}" — pass the article too.
          role: opts.role === 'admin' ? 'an administrator' : 'a member',
          inviteUrl: opts.inviteUrl,
          expiresInDays: opts.expiresInDays,
          email: opts.to,
        },
      })
      return
    } catch (err) {
      if (!isSmtpConfigured()) throw err
      console.error('[noema-mail] Loops invite send failed — falling back to SMTP:', err)
    }
  } else if (isLoopsConfigured()) {
    console.warn('[noema-mail] LOOPS_API_KEY is set but LOOPS_TEMPLATE_INVITE is missing — Loops is staged but not published yet (see scripts/loops-provision.ts). Sending this invite over SMTP instead.')
  }
  await sendMail(renderInviteEmail(opts))
}
