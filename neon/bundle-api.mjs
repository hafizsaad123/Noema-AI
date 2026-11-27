// Custom bundler for the `api` Neon Function (declared in neon.ts).
//
// Mirrors the CLI's default esbuild bundle (esm / node / minified) and adds
// the one thing the default cannot ship: the linux-arm64 Prisma query engine
// committed at src/generated/prisma/. The engine is staged next to index.mjs
// so src/server/neon-function.ts can locate it via import.meta.url and point
// PRISMA_QUERY_ENGINE_LIBRARY at it at runtime.
//
// Runs both for `neon deploy` and `neon dev` (the dev server honors custom
// bundlers), so local dev exercises the exact same bundle layout.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')

/** Build the single-file bundle with the same settings the Neon CLI uses. */
export async function bundleApi(fn) {
  const entry = path.isAbsolute(fn.source)
    ? fn.source
    : path.resolve(root, fn.source)
  if (!existsSync(entry)) {
    throw new Error(`[bundle-api] entry not found: ${entry}`)
  }

  // Resolve esbuild from the project's node_modules (it is a devDependency).
  const require = createRequire(import.meta.url)
  let esbuild
  try {
    esbuild = require('esbuild')
  } catch {
    throw new Error(
      '[bundle-api] esbuild is not installed. Run `npm install` first (esbuild is a devDependency).'
    )
  }

  const result = await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    outfile: 'index.mjs',
    write: false,
    minify: true,
    format: 'esm',
    platform: 'node',
    target: 'node24',
    metafile: true,
    logLevel: 'warning',
    external: [],
    banner: {
      // Same interop banner the Neon CLI emits: CJS deps expect require,
      // __filename and __dirname inside the ESM bundle.
      js: "import{createRequire as ___cr}from'module';import{fileURLToPath as ___f}from'url';import{dirname as ___d}from'path';const require=___cr(import.meta.url);const __filename=___f(import.meta.url);const __dirname=___d(__filename);",
    },
  })

  const out = result.outputFiles ?? []
  if (out.length === 0) throw new Error('[bundle-api] esbuild produced no output')

  // Every output file (index.mjs + any dynamic-import chunks), keyed by
  // basename — the same convention the Neon CLI's default bundler uses.
  const files = {}
  for (const f of out) {
    const name = path.basename(f.path)
    files[name] = f.text
  }

  // Stage the arm64 Prisma query engine next to the bundle.
  const engineDir = path.resolve(root, 'src', 'generated', 'prisma')
  const engine = readdirSync(engineDir).find((f) =>
    /^libquery_engine-linux-arm64-openssl-3\.0\.x\.so\.node$/.test(f)
  )
  if (!engine) {
    throw new Error(
      `[bundle-api] arm64 Prisma engine missing in ${engineDir}. Run \`npm run db:generate:pg\` and commit the generated client.`
    )
  }
  const enginePath = path.join(engineDir, engine)
  const engineStat = statSync(enginePath)
  if (engineStat.size < 1024 * 1024) {
    throw new Error(
      `[bundle-api] engine file looks wrong (${engineStat.size} bytes): ${enginePath}`
    )
  }

  return {
    ...files,
    [engine]: readFileSync(enginePath),
  }
}

export default bundleApi
