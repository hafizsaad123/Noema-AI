#!/usr/bin/env node
// Build the pre-rendered static web frontend for Netlify (`npm run build:web`).
//
// The product frontend is a hash-routed SPA (everything behind "/"), so it
// can be fully pre-rendered. The API routes and the middleware live on the
// API host (Render), and Next.js refuses to statically export route handlers
// and middleware — so this script moves them aside for the duration of the
// static build and restores them afterwards (always, even on failure).
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const stash = path.join(root, '.build-stash')
const apiDir = path.join(root, 'src', 'app', 'api')
const middlewareFile = path.join(root, 'src', 'middleware.ts')
const nextBin = path.join('node_modules', 'next', 'dist', 'bin', 'next')

const moved = []

function restore() {
  for (const { original, stashed } of [...moved].reverse()) {
    try {
      renameSync(stashed, original)
    } catch {
      // Never let a restore failure mask the build result.
    }
  }
  try {
    rmSync(stash, { recursive: true, force: true })
  } catch {
    // ignore
  }
}

try {
  mkdirSync(stash, { recursive: true })
  if (existsSync(apiDir)) {
    const stashed = path.join(stash, 'api')
    renameSync(apiDir, stashed)
    moved.push({ original: apiDir, stashed })
    console.log('[build:web] moved src/app/api aside for the static build')
  }
  if (existsSync(middlewareFile)) {
    const stashed = path.join(stash, 'middleware.ts')
    renameSync(middlewareFile, stashed)
    moved.push({ original: middlewareFile, stashed })
    console.log('[build:web] moved src/middleware.ts aside for the static build')
  }

  // Prefer a real node binary (Netlify/CI run this with node; the sandbox may
  // run it via bun, whose next CLI also works — but node is the safe default).
  const nodeBin = /bun$/i.test(process.execPath) ? 'node' : process.execPath
  const result = spawnSync(nodeBin, [nextBin, 'build'], {
    stdio: 'inherit',
    env: { ...process.env, NEXT_WEB: '1' },
  })
  if (result.status !== 0) {
    process.exitCode = result.status ?? 1
  }
} finally {
  restore()
}

if (!existsSync(path.join(root, 'out', 'index.html'))) {
  console.error('[build:web] FAIL — out/index.html was not produced.')
  process.exit(1)
}
console.log('[build:web] static frontend is ready in ./out')
