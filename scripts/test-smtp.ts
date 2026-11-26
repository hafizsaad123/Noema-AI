// Quick SMTP credential test — sends one email through the configured Gmail
// transport. Run with: bun scripts/test-smtp.ts
import nodemailer from 'nodemailer'

const env = (await Bun.file('.env').text())
  .split('\n')
  .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
  .map((l) => l.split('=').map((s) => s.trim()))
  .reduce<Record<string, string>>((acc, [k, v]) => {
    acc[k] = (v ?? '').replace(/^"(.*)"$/, '$1')
    return acc
  }, {})

const host = env.SMTP_HOST ?? 'smtp.gmail.com'
const port = Number(env.SMTP_PORT ?? 465)
const user = env.SMTP_USER ?? ''
const pass = env.SMTP_PASSWORD ?? ''

console.log(`Testing SMTP ${host}:${port} as ${user} (password length: ${pass.length})`)

const transporter = nodemailer.createTransport({
  host,
  port,
  secure: port === 465,
  auth: { user, pass },
})

try {
  const info = await transporter.sendMail({
    from: env.EMAIL_FROM ?? user,
    to: user,
    subject: 'Noema SMTP test — success',
    text: 'This confirms your Noema transactional email transport works.',
    html: '<p>This confirms your <strong>Noema</strong> transactional email transport works.</p>',
  })
  console.log('SENT OK:', info.messageId, '→ accepted:', info.accepted.join(', '))
} catch (err) {
  console.error('SEND FAILED:', err instanceof Error ? err.message : err)
  process.exit(1)
}
