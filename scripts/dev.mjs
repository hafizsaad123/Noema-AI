#!/usr/bin/env node
// Local dev orchestrator (`bun run dev` / `npm run dev`).
//
// Runs the final stack's backend and frontend locally:
//
//   1. The API — the SAME Netlify Function bundle that deploys to production
//      (scripts/build-api.mjs), served on port 8787 by scripts/api-server.mjs
//      against the local SQLite database (DATABASE_URL in .env).
//   2. The Next.js dev server on port 3000 — the SPA frontend, which proxies
//      /api/* to the API server (next.config.ts rewrites).
//
// Idempotent: if the API already answers on 8787 (a previous orchestrator
// run), it is reused and only the Next server is started.
import { spawn, spawnSync } from 'node:child_process'
import { openSync, closeSync, existsSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const FUNCTION_PORT = Number(process.env.LOCAL_API_PORT ?? 8787)
const apiLog = path.join(root, 'api-server.log')

function functionUp() {
  try {
    const res = spawnSync('curl', ['-s', '-o', '/dev/null', '-w', '%{http_code}', `http://127.0.0.1:${FUNCTION_PORT}/api`], { timeout: 5000 })
    return String(res.stdout ?? '').trim() === '200'
  } catch {
    return false
  }
}

// Build the API bundle first (fast; seconds). Reusing an already-running
// server below still serves the freshly built bundle only if nothing is up —
// if the server from a previous run is up, API code changes require a
// restart (kill the process in api-server.log or rerun after `pkill -f api-server`).
if (!functionUp()) {
  const built = spawnSync(process.execPath.match(/bun$/i) ? 'node' : process.execPath, [path.join(root, 'scripts', 'build-api.mjs')], { stdio: 'inherit', cwd: root })
  if (built.status !== 0) {
    console.error('[dev] build:api failed — see the esbuild output above.')
    process.exit(1)
  }
}

function startApiServer() {
  const fd = openSync(apiLog, 'w')
  const child = spawn(process.execPath.match(/bun$/i) ? 'node' : process.execPath, [path.join(root, 'scripts', 'api-server.mjs')], {
    cwd: root,
    stdio: ['ignore', fd, fd],
    detached: true,
    env: process.env,
  })
  child.unref()
  closeSync(fd)
  console.log(`[dev] api-server starting (production API bundle on :${FUNCTION_PORT}) — log: api-server.log`)
}

if (!functionUp()) startApiServer()

const started = Date.now()
while (Date.now() - started < 60_000) {
  if (functionUp()) break
  const waited = Math.floor((Date.now() - started) / 1000)
  if (waited % 5 === 0) process.stdout.write(`\r[dev] waiting for the API server… ${waited}s`)
  spawnSync('sleep', ['1'])
}
process.stdout.write('\n')
const ready = functionUp()
console.log(ready ? '[dev] API server is up' : '[dev] WARNING: API server not responding yet — check api-server.log; the frontend will 502 on /api calls until it is up')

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
