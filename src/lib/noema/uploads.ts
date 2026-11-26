// NOEMA file storage — one interface, two interchangeable backends.
//
//   1. Supabase Storage — the production backend. Enabled by setting
//      SUPABASE_SERVICE_ROLE_KEY (together with NEXT_PUBLIC_SUPABASE_URL).
//      The bucket `noema-uploads` is created automatically on first upload.
//      Files are referenced in the database as `supabase://noema-uploads/<path>`.
//
//   2. Local disk (storage/uploads/) — the zero-config fallback for local
//      development. Files are referenced by absolute local path.
//
// Server-side only.
import { randomBytes } from 'crypto'
import { mkdir, readFile, writeFile, unlink } from 'fs/promises'
import path from 'path'

const BUCKET = 'noema-uploads'
const SUPABASE_PREFIX = `supabase://${BUCKET}/`
const LOCAL_ROOT = path.join(process.cwd(), 'storage', 'uploads')

const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '')
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''

export function isSupabaseStorage(): boolean {
  return Boolean(supabaseUrl && serviceKey)
}

function safeName(fileName: string): string {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120)
}

/** Server-side object path: dated folder + random prefix (no collisions). */
function objectPathFor(fileName: string): string {
  const stamp = new Date().toISOString().slice(0, 10)
  const unique = randomBytes(6).toString('hex')
  return `${stamp}/${unique}-${safeName(fileName)}`
}

function supabaseHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    apikey: serviceKey,
    authorization: `Bearer ${serviceKey}`,
    ...extra,
  }
}

let bucketReady = false

/** Create the bucket once per process (409 = already exists = fine). */
async function ensureBucket(): Promise<void> {
  if (bucketReady) return
  await fetch(`${supabaseUrl}/storage/v1/bucket`, {
    method: 'POST',
    headers: supabaseHeaders({ 'content-type': 'application/json' }),
    body: JSON.stringify({
      id: BUCKET,
      name: BUCKET,
      public: false,
      file_size_limit: 26214400, // 25 MB per object
    }),
  }).catch(() => undefined)
  bucketReady = true
}

export interface StoredUpload {
  ref: string
}

/**
 * Persist an uploaded file. Returns a storage reference for the database, or
 * throws with a readable message when the file could not be stored.
 */
export async function saveUpload(
  fileName: string,
  data: Buffer,
  mimeType?: string
): Promise<StoredUpload> {
  if (isSupabaseStorage()) {
    await ensureBucket()
    const objectPath = objectPathFor(fileName)
    const res = await fetch(
      `${supabaseUrl}/storage/v1/object/${BUCKET}/${objectPath}`,
      {
        method: 'POST',
        headers: supabaseHeaders({
          'content-type': mimeType && mimeType !== '' ? mimeType : 'application/octet-stream',
          'x-upsert': 'false',
        }),
        body: new Uint8Array(data),
      }
    )
    if (!res.ok) {
      const detail = await res.text().catch(() => '')
      throw new Error(
        `The file could not be stored (${res.status}): ${detail.slice(0, 200)}`
      )
    }
    return { ref: `${SUPABASE_PREFIX}${objectPath}` }
  }

  // Local disk fallback (dev).
  const objectPath = objectPathFor(fileName)
  const target = path.join(LOCAL_ROOT, objectPath)
  await mkdir(path.dirname(target), { recursive: true })
  await writeFile(target, data)
  return { ref: target }
}

/**
 * Read a stored file back. Accepts Supabase refs (`supabase://…`) and local
 * absolute paths (with a containment check — only files inside the uploads
 * root are ever served). Returns null when the file is gone.
 */
export async function readUpload(ref: string | null | undefined): Promise<Buffer | null> {
  if (!ref) return null

  if (ref.startsWith(SUPABASE_PREFIX)) {
    if (!isSupabaseStorage()) return null
    const objectPath = ref.slice(SUPABASE_PREFIX.length)
    const res = await fetch(`${supabaseUrl}/storage/v1/object/${BUCKET}/${objectPath}`, {
      headers: supabaseHeaders(),
    })
    if (!res.ok) return null
    return Buffer.from(await res.arrayBuffer())
  }

  // Local path: defense in depth — only serve inside the uploads root.
  const resolved = path.resolve(ref)
  if (!resolved.startsWith(LOCAL_ROOT + path.sep)) return null
  return readFile(resolved).catch(() => null)
}

/** Best-effort delete of a stored file. Never throws. */
export async function deleteUpload(ref: string | null | undefined): Promise<void> {
  if (!ref) return
  try {
    if (ref.startsWith(SUPABASE_PREFIX)) {
      if (!isSupabaseStorage()) return
      const objectPath = ref.slice(SUPABASE_PREFIX.length)
      await fetch(`${supabaseUrl}/storage/v1/object/${BUCKET}/${objectPath}`, {
        method: 'DELETE',
        headers: supabaseHeaders(),
      })
      return
    }
    const resolved = path.resolve(ref)
    if (resolved.startsWith(LOCAL_ROOT + path.sep)) {
      await unlink(resolved).catch(() => undefined)
    }
  } catch {
    // Deleting storage must never block a product flow.
  }
}
