// NOEMA — password vault.
//
// Noema deliberately has NO password reset (no email verification, no reset
// flow). Instead of a reset, users are given their exact credentials in
// Settings and can download them as a .txt file — which requires the server
// to keep a recoverable copy of the password next to the login hash.
//
// The recoverable copy is encrypted at rest with AES-256-GCM. The key lives
// in db/vault.key — generated once, kept in git next to the database file so
// account recovery survives every deploy/rebuild scenario (the same way
// db/custom.db does).
//
// Server-side only.

import { createCipheriv, createDecipheriv, randomBytes } from 'crypto'
import { existsSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'

const KEY_FILE = join(process.cwd(), 'db', 'vault.key')
const KEY_BYTES = 32 // AES-256

let cachedKey: Buffer | null = null

/**
 * Load (or lazily create) the vault key. The file is created with a random
 * key on first use; it must never be regenerated once accounts exist, or
 * stored passwords become undecryptable.
 */
function vaultKey(): Buffer {
  if (cachedKey) return cachedKey
  // Production: the key comes from the environment (deploy targets have
  // ephemeral disks — a file would be regenerated on every deploy and stored
  // passwords would become undecryptable). Generate once with:
  //   openssl rand -hex 32
  const envKey = process.env.VAULT_KEY?.trim()
  if (envKey && /^[0-9a-f]{64}$/i.test(envKey)) {
    cachedKey = Buffer.from(envKey, 'hex')
    return cachedKey
  }
  if (existsSync(KEY_FILE)) {
    const hex = readFileSync(KEY_FILE, 'utf8').trim()
    if (/^[0-9a-f]{64}$/i.test(hex)) {
      cachedKey = Buffer.from(hex, 'hex')
      return cachedKey
    }
  }
  // First run: generate and persist. db/ is git-tracked — commit vault.key
  // together with the database so recovery always works.
  const key = randomBytes(KEY_BYTES)
  writeFileSync(KEY_FILE, key.toString('hex') + '\n', { mode: 0o600 })
  cachedKey = key
  return cachedKey
}

/** Encrypt a password into a self-contained "v1:iv:tag:ciphertext" string. */
export function encryptPassword(plaintext: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', vaultKey(), iv)
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `v1:${iv.toString('hex')}:${tag.toString('hex')}:${ciphertext.toString('hex')}`
}

/**
 * Decrypt a stored password. Returns null when the entry is missing or
 * unreadable (unknown version, wrong key) — callers degrade gracefully by
 * telling the user to set a new password in Settings.
 */
export function decryptPassword(stored: string | null | undefined): string | null {
  if (!stored) return null
  const parts = stored.split(':')
  if (parts.length !== 4 || parts[0] !== 'v1') return null
  try {
    const iv = Buffer.from(parts[1], 'hex')
    const tag = Buffer.from(parts[2], 'hex')
    const ciphertext = Buffer.from(parts[3], 'hex')
    const decipher = createDecipheriv('aes-256-gcm', vaultKey(), iv)
    decipher.setAuthTag(tag)
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
  } catch {
    return null
  }
}
