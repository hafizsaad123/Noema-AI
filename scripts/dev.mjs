#!/usr/bin/env node
// Local dev orchestrator (`npm run dev`).
//
// Runs the final stack's backend and frontend locally:
//
//   1. The API — the SAME Neon Function that deploys to production
//      (neon.ts · `neon dev`), serving src/server/** on port 8787 against
//      the local SQLite database (DATABASE_URL in .env).
//   2. The Next.js dev server on port 3000 — the SPA frontend, which proxies
//      /api/* to the function (next.config.ts rewrites).
//
// Idempotent: if the function already answers on 8787 (a previous orchestrator
// run), it is reused and only the Next server is started.
import { spawn, spawnSync } from 'node:child_process'
import { openSync, closeSync, existsSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const FUNCTION_PORT = Number(process.env.LOCAL_API_PORT ?? 8787)
const neonLog = path.join(root, 'neon-dev.log')

function functionUp() {
  try {
    const res = spawnSync('curl', ['-s', '-o', '/dev/null', '-w', '%{http_code}', `http://127.0.0.1:${FUNCTION_PORT}/api`], { timeout: 5000 })
    const code = String(res.stdout ?? '').trim()
    return code === '200'
  } catch {
    return false
  }
}

function startNeonDev() {
  // Fresh log per invocation (hot-reload noise from previous runs is not useful).
  const fd = openSync(neonLog, 'w')
  const child = spawn('neon', ['dev'], {
    cwd: root,
    stdio: ['ignore', fd, fd],
    detached: true,
    env: process.env,
  })
  child.unref()
  closeSync(fd)
  console.log(`[dev] neon dev starting (API function on :${FUNCTION_PORT}) — log: neon-dev.log`)
}

function waitForFunction(timeoutMs) {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (functionUp()) return true
    const waited = Math.floor((Date.now() - started) / 1000)
    if (waited % 5 === 0) process.stdout.write(`\r[dev] waiting for the API function… ${waited}s`)
    spawnSync('sleep', ['1'])
  }
  process.stdout.write('\n')
  return false
}

if (!existsSync(path.join(root, 'neon.ts'))) {
  console.error('[dev] neon.ts not found — run `neon init` first.')
  process.exit(1)
}

if (!functionUp()) startNeonDev()

const ready = waitForFunction(120_000)
process.stdout.write(ready ? '\n[dev] API function is up\n' : '\n[dev] WARNING: API function not responding yet — check neon-dev.log; the frontend will 502 on /api calls until it is up\n')

// next dev — output goes to the console AND dev.log (the old `| tee dev.log`).
const tee = spawn('sh', ['-c', 'exec next dev -p 3000 2>&1 | tee dev.log'], {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
})

const shutdown = (signal) => {
  try { tee.kill(signal) } catch { /* already gone */ }
}
process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
tee.on('exit', (code) => process.exit(code ?? 0))
