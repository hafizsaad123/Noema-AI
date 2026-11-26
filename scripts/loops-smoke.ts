#!/usr/bin/env bun
/**
 * scripts/loops-smoke.ts
 *
 * End-to-end smoke test for the Loops email pipeline (run AFTER
 * scripts/loops-provision.ts reports "All templates published" and the
 * LOOPS_TEMPLATE_* IDs are uncommented in .env):
 *
 *   1. Creates a throwaway mail.tm inbox
 *   2. Registers it on the local Noema app -> OTP email should go via Loops
 *   3. Reads the OTP from the inbox and verifies the account
 *   4. Requests a password reset -> reset email should go via Loops
 *   5. Asserts both emails really came through Loops (the From address is
 *      the Loops sending domain — the SMTP fallback would show gmail.com)
 *   6. Deletes the throwaway user from the database
 *
 * Exit codes: 0 = Loops pipeline verified live, 1 = failure (reason printed).
 */
import { PrismaClient } from '@prisma/client'

const APP = process.env.SMOKE_APP_URL ?? 'http://localhost:3000'
const db = new PrismaClient()
const PASSWORD = 'LoopsSmoke123!'

interface MailTmMessage {
  id: string
  subject: string
  from: { address: string }
  createdAt: string
}

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init)
  const body = (await res.json().catch(() => ({}))) as any
  if (!res.ok) throw new Error(`${init?.method ?? 'GET'} ${url} -> ${res.status}: ${JSON.stringify(body).slice(0, 200)}`)
  return body as T
}

async function waitForEmail(jwt: string, subjectNeedle: string, timeoutMs = 90_000): Promise<MailTmMessage> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const list = await json<{ 'hydra:member': MailTmMessage[] }>('https://api.mail.tm/messages', {
      headers: { authorization: `Bearer ${jwt}` },
    })
    const hit = list['hydra:member'].find((m) => m.subject.includes(subjectNeedle))
    if (hit) return hit
    await new Promise((r) => setTimeout(r, 3_000))
  }
  throw new Error(`no email matching "${subjectNeedle}" arrived within ${timeoutMs / 1000}s`)
}

function assertLoopsDelivery(msg: MailTmMessage, what: string): void {
  const from = msg.from?.address ?? ''
  if (/gmail\.com$/i.test(from)) {
    throw new Error(`${what} arrived via the SMTP FALLBACK (${from}), not via Loops — check the LOOPS_TEMPLATE_* IDs in .env and dev.log`)
  }
  console.log(`  delivered via Loops (from: ${from}) ✓`)
}

async function main() {
  console.log('Loops smoke test — registering a throwaway user end-to-end…')

  // 1. Throwaway inbox (mail.tm strips dots — keep the address dot-free).
  const domains = await json<{ 'hydra:member': { domain: string }[] }>('https://api.mail.tm/domains')
  const domain = domains['hydra:member'][0]?.domain
  if (!domain) throw new Error('mail.tm returned no domains')
  const address = `loopssmoke${Date.now()}@${domain}`
  await json('https://api.mail.tm/accounts', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ address, password: PASSWORD }),
  })
  const { token: jwt } = await json<{ token: string }>('https://api.mail.tm/token', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ address, password: PASSWORD }),
  })
  console.log(`  inbox ${address} ready`)

  try {
    // 2. Register on the app -> OTP.
    await json(`${APP}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Loops Smoke Test', email: address, password: PASSWORD }),
    })
    const otpMsg = await waitForEmail(jwt, 'is your Noema verification code')
    console.log(`  OTP email: "${otpMsg.subject}"`)
    assertLoopsDelivery(otpMsg, 'OTP')

    // 3. Verify the account with the code from the subject.
    const code = (otpMsg.subject.match(/\b(\d{6})\b/) ?? [])[1]
    if (!code) throw new Error('could not extract the 6-digit code from the OTP email subject')
    await json(`${APP}/api/auth/verify-email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: address, code }),
    })
    console.log('  account verified ✓')

    // 4. Password reset -> reset email.
    await json(`${APP}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: address }),
    })
    const resetMsg = await waitForEmail(jwt, 'Reset your Noema password')
    console.log(`  reset email: "${resetMsg.subject}"`)
    assertLoopsDelivery(resetMsg, 'password reset')

    console.log('\nLoops pipeline verified live — OTP and reset emails delivered through Loops.')
  } finally {
    // 5. Always clean up the throwaway user.
    const user = await db.user.findUnique({ where: { email: address } })
    if (user) {
      await db.session.deleteMany({ where: { userId: user.id } })
      await db.emailOtp.deleteMany({ where: { userId: user.id } })
      await db.user.delete({ where: { id: user.id } })
      console.log(`  cleaned up test user ${address}`)
    }
  }
}

main()
  .catch((err) => {
    console.error(`\nSmoke test failed: ${err instanceof Error ? err.message : err}`)
    process.exitCode = 1
  })
  .finally(() => db.$disconnect())
