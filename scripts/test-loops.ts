// Quick Loops provider test — verifies the API key and sends one real
// transactional email through a published template.
//
// Usage:
//   bun scripts/test-loops.ts                       # config report only
//   bun scripts/test-loops.ts <templateId> [email]  # send a test email
//
// The templateId defaults to LOOPS_TEMPLATE_OTP from .env; the recipient
// defaults to SMTP_USER (you). Run with: bun scripts/test-loops.ts
const env = (await Bun.file('.env').text())
  .split('\n')
  .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
  .map((l) => l.split('=').map((s) => s.trim()))
  .reduce<Record<string, string>>((acc, [k, v]) => {
    acc[k] = (v ?? '').replace(/^"(.*)"$/, '$1')
    return acc
  }, {})

const apiKey = env.LOOPS_API_KEY ?? ''
const args = process.argv.slice(2)
const templateId = args[0] ?? env.LOOPS_TEMPLATE_OTP ?? ''
const to = args[1] ?? env.SMTP_USER ?? ''

console.log('— Noema Loops provider test —')
console.log(`API key:        ${apiKey ? `set (${apiKey.slice(0, 6)}…${apiKey.slice(-4)})` : 'NOT SET'}`)
console.log(`Template ID:    ${templateId || '(none)'}`)
console.log(`Recipient:      ${to || '(none)'}`)
console.log(`OTP template:   ${env.LOOPS_TEMPLATE_OTP || '— (OTP stays on SMTP)'}`)
console.log(`Reset template: ${env.LOOPS_TEMPLATE_RESET || '— (reset stays on SMTP)'}`)
console.log(`Invite template:${env.LOOPS_TEMPLATE_INVITE ? ` ${env.LOOPS_TEMPLATE_INVITE}` : '   — (invite stays on SMTP)'}`)

if (!apiKey) {
  console.error('\nLOOPS_API_KEY is not set. Add it to .env first.')
  process.exit(1)
}
if (!templateId || !to) {
  console.error('\nPass a template ID and recipient: bun scripts/test-loops.ts <templateId> [email]')
  process.exit(1)
}

try {
  const res = await fetch('https://app.loops.so/api/v1/transactional', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${apiKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      email: to,
      transactionalId: templateId,
      dataVariables: {
        name: 'Loops Test',
        email: to,
        code: '123456',
        expiresInMinutes: 10,
        resetUrl: 'https://example.com/reset/test',
        inviterName: 'Loops Test',
        workspaceName: 'Test Workspace',
        role: 'member',
        inviteUrl: 'https://example.com/invite/test',
        expiresInDays: 7,
      },
    }),
    signal: AbortSignal.timeout(15_000),
  })
  const body = (await res.json().catch(() => ({}))) as { success?: boolean; message?: string }
  if (res.ok && body.success) {
    console.log(`\nSENT OK → ${to}. Check the inbox (and spam) for the template email.`)
  } else {
    console.error(`\nSEND FAILED (HTTP ${res.status}):`, body.message ?? JSON.stringify(body))
    if (res.status === 400 && /not published/i.test(body.message ?? '')) {
      console.error('Hint: publish the transactional email in the Loops editor first.')
    }
    if (res.status === 400 && /missing required data variable/i.test(body.message ?? '')) {
      console.error('Hint: the template requires data variables not present in this test payload.')
    }
    process.exit(1)
  }
} catch (err) {
  console.error('\nREQUEST FAILED:', err instanceof Error ? err.message : err)
  process.exit(1)
}
