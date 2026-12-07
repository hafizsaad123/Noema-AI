#!/usr/bin/env node
// Local API server — runs the PRODUCTION Netlify function bundle on :8787.
//
// The Next dev server rewrites /api/* here (next.config.ts), so local dev
// exercises the exact code that deploys to Netlify — zero drift between dev
// and production. Body and response streams pass through 1:1, which keeps
// the ask pipeline's SSE streaming working locally.
import { createServer } from 'node:http'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const PORT = Number(process.env.LOCAL_API_PORT ?? 8787)
const bundle = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'netlify',
  'functions',
  'api',
  'index.mjs'
)

if (!existsSync(bundle)) {
  console.error('[api-server] bundle missing — run `npm run build:api` first.')
  process.exit(1)
}

const mod = await import(`file://${bundle}`)
const handler = mod.default
if (typeof handler !== 'function') {
  console.error('[api-server] bundle has no default handler export.')
  process.exit(1)
}

createServer(async (req, res) => {
  try {
    const host = req.headers.host ?? `127.0.0.1:${PORT}`
    const url = `http://${host}${req.url ?? '/'}`
    const hasBody = !['GET', 'HEAD'].includes(req.method ?? 'GET')
    const request = new Request(url, {
      method: req.method,
      headers: req.headers,
      ...(hasBody ? { body: Readable.toWeb(req), duplex: 'half' } : {}),
      redirect: 'manual',
    })
    const response = await handler(request, { port: PORT })

    // Flat header pairs; set-cookie must stay multi-valued (session + clear).
    const raw = [...response.headers].filter(([k]) => k.toLowerCase() !== 'set-cookie')
    const cookies = response.headers.getSetCookie?.() ?? []
    if (cookies.length) raw.push(['set-cookie', cookies])
    res.writeHead(response.status, raw)

    if (response.body) {
      await pipeline(Readable.fromWeb(response.body), res)
    } else {
      res.end()
    }
  } catch (err) {
    console.error('[api-server]', err)
    if (!res.headersSent) res.writeHead(500, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error: 'Local API server error' }))
  }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`[api-server] serving the production API bundle on http://127.0.0.1:${PORT}`)
})
