#!/usr/bin/env node
// Build the API as a Netlify Function bundle: netlify/functions/api/.
//
//   index.mjs                     — the entire REST API (esbuild, ESM, minified)
//   libquery_engine-*.so.node    — the Prisma query engines for every host the
//                                   function may boot on (staged next to the
//                                   bundle; src/server/engine-path.ts picks the
//                                   one matching the running OS at boot).
//
// Runs in two places:
//   - on Netlify, as part of the site build (netlify.toml: build:web + build:api)
//   - locally, from scripts/dev.mjs — so local dev serves the exact same
//     bundle Netlify deploys (scripts/api-server.mjs runs it on :8787).
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const entry = path.join(root, 'src', 'server', 'netlify-function.ts')
const outDir = path.join(root, 'netlify', 'functions', 'api')
const engineDir = path.join(root, 'src', 'generated', 'prisma')

if (!existsSync(entry)) {
  console.error(`[build:api] entry not found: ${entry}`)
  process.exit(1)
}

// Resolve esbuild from the project's node_modules (it is a devDependency).
const require = createRequire(import.meta.url)
let esbuild
try {
  esbuild = require('esbuild')
} catch {
  console.error('[build:api] esbuild is not installed. Run `npm install` first.')
  process.exit(1)
}

// Fresh output directory (stale engines from a previous build must not linger).
rmSync(outDir, { recursive: true, force: true })
mkdirSync(outDir, { recursive: true })

const result = await esbuild.build({
  entryPoints: [entry],
  outfile: path.join(outDir, 'index.mjs'),
  bundle: true,
  minify: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  metafile: true,
  logLevel: 'warning',
  absWorkingDir: root,
  external: [],
  banner: {
    // CJS deps inlined into the ESM bundle expect require, __filename and
    // __dirname — provide them as GLOBALS (globalThis), never as lexical
    // declarations: Netlify's function pipeline re-bundles index.mjs and
    // injects its own `const __filename` shims — a lexical declaration here
    // would collide ("Identifier '__filename' has already been declared").
    // When Netlify's shims exist they shadow these globals with the same
    // values, so both paths work.
    js: "import{createRequire as ___cr}from'module';import{fileURLToPath as ___f}from'url';import{dirname as ___d}from'path';globalThis.require??=___cr(import.meta.url);globalThis.__filename??=___f(import.meta.url);globalThis.__dirname??=___d(___f(import.meta.url));",
  },
})

if (result.errors.length > 0 || !existsSync(path.join(outDir, 'index.mjs'))) {
  console.error('[build:api] esbuild produced no output')
  process.exit(1)
}

// Stage every Prisma engine the generated client ships next to the bundle.
let staged = 0
for (const file of readdirSync(engineDir)) {
  if (!/^libquery_engine-.*\.so\.node$/.test(file)) continue
  const from = path.join(engineDir, file)
  if (statSync(from).size < 1024 * 1024) continue // a broken/partial engine
  copyFileSync(from, path.join(outDir, file))
  staged++
}
if (staged === 0) {
  console.error(
    `[build:api] no Prisma engines found in ${engineDir}. Run \`npm run db:generate:pg\` and commit the generated client.`
  )
  process.exit(1)
}

console.log(`[build:api] Netlify function ready: netlify/functions/api/index.mjs (+${staged} Prisma engines)`)
