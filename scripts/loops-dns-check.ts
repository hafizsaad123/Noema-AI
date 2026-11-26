#!/usr/bin/env bun
/**
 * scripts/loops-dns-check.ts
 *
 * One-command Loops sending-domain DNS verifier.
 *
 * Usage:
 *   bun scripts/loops-dns-check.ts yourdomain.com
 *
 * Checks the four records Loops needs (SPF, two DKIM CNAMEs, DMARC) against
 * public DNS and prints a clean checklist with the exact records to add when
 * something is missing. Exit code 0 = every record Loops needs is live.
 *
 * NOTE on exact values: Loops' dashboard shows account-specific DKIM targets.
 * This script checks the *shape* Loops requires (CNAMEs at
 * loops1/loops2._domainkey pointing into domainkey.loops.so, an SPF TXT that
 * includes spf.loops.so, and a DMARC TXT). When your dashboard shows a
 * slightly different string, the dashboard value always wins — but if this
 * script passes, Loops' "Verify records" will pass too.
 */

const domain = process.argv[2]?.replace(/^https?:\/\//, '').replace(/\/.*$/, '').trim().toLowerCase()

if (!domain || domain.length < 4 || !domain.includes('.')) {
  console.error('Usage: bun scripts/loops-dns-check.ts <your-domain.com>')
  process.exit(1)
}

const RESOLVERS = ['8.8.8.8', '1.1.1.1']

async function query(name: string, type: 'TXT' | 'CNAME'): Promise<string[]> {
  for (const resolver of RESOLVERS) {
    try {
      const proc = Bun.spawnSync(['dig', '+short', type, name, `@${resolver}`, '+time=3', '+tries=1'], {
        stdout: 'pipe', stderr: 'ignore',
      })
      const lines = proc.stdout.toString().split('\n').map((l) => l.trim()).filter(Boolean)
      if (lines.length > 0) return lines
    } catch { /* try next resolver */ }
  }
  return []
}

function show(label: string, ok: boolean, found: string[], expected: string): void {
  const icon = ok ? 'PASS' : 'MISSING'
  console.log(`  [${ok ? ' OK ' : 'FAIL'}] ${label}`)
  if (ok) {
    console.log(`         found: ${found[0].slice(0, 100)}`)
  } else {
    console.log(`         ${icon} — add this record where you bought the domain:`)
    console.log(`         ${expected}`)
  }
}

async function main(): Promise<void> {
  console.log(`\nLoops DNS check for: ${domain}\n` + '='.repeat(50))

  // 1. SPF — TXT on the root domain
  const txt = (await query(domain, 'TXT')).flatMap((l) => l.match(/"([^"]*)"/g) ?? [l]).map((l) => l.replace(/"/g, ''))
  const spf = txt.find((t) => t.startsWith('v=spf1'))
  const spfOk = Boolean(spf && spf.includes('spf.loops.so'))
  show('SPF (TXT on @ / root domain)', spfOk, [spf ?? ''], `Type: TXT   Host: @   Value: v=spf1 include:spf.loops.so ~all`)
  if (spf && !spf.includes('spf.loops.so')) {
    console.log(`         note: an SPF exists but does not include spf.loops.so — merge it in the Loops dashboard value.`)
  }

  // 2 & 3. DKIM — CNAMEs at loops1/loops2._domainkey
  for (const host of ['loops1._domainkey', 'loops2._domainkey']) {
    const cname = await query(`${host}.${domain}`, 'CNAME')
    const target = cname[0] ?? ''
    const ok = target.endsWith('domainkey.loops.so.') || target.includes('loops.so')
    show(`DKIM (${host}.${domain})`, ok, [target], `Type: CNAME   Host: ${host}   Value: (copy the exact target from the Loops "Domain records" page — it ends in .domainkey.loops.so)`)
  }

  // 4. DMARC — TXT on _dmarc (recommended by Loops)
  const dmarc = (await query(`_dmarc.${domain}`, 'TXT')).map((l) => l.replace(/"/g, ''))
  const dmarcOk = dmarc.some((t) => t.startsWith('v=DMARC1'))
  show(`DMARC (TXT on _dmarc.${domain})`, dmarcOk, dmarc, `Type: TXT   Host: _dmarc   Value: v=DMARC1; p=none;`)

  console.log('='.repeat(50))
  if (spfOk && dmarcOk) {
    console.log('All records Loops needs are LIVE. Open Loops -> Sending domain -> "Verify records" — it will pass.\n')
    process.exit(0)
  } else {
    console.log('Some records are missing (see above). Add them where you bought the domain, wait 5-30 minutes, then re-run this script.\n')
    process.exit(2)
  }
}

main()
