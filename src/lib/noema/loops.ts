// NOEMA — Loops (loops.so) transactional email provider.
//
// Loops sends pre-built templates that live in the Loops editor. The API
// takes the recipient, a transactional template ID and the data variables
// the template declares — content itself lives in Loops.
//
// Templates are provisioned by scripts/loops-provision.ts (the source of
// truth for subjects, sender settings and LMX content). Publishing them in
// Loops requires a verified sending domain; until then the mailer falls
// back to SMTP, so user-facing email keeps flowing either way.
//
// Send endpoint: POST https://app.loops.so/api/v1/transactional
//   Authorization: Bearer <api key>
//   Idempotency-Key: <uuid>   — retries can never duplicate an email
//   { email, transactionalId, dataVariables, addToAudience? }
//
// Server-side only. Used by the mailer when LOOPS_API_KEY + the per-kind
// template ID are configured.
const LOOPS_API_BASE = () => process.env.LOOPS_API_BASE ?? 'https://app.loops.so/api'

// Env is read at call time (not module load) so .env edits hot-apply in dev
// without a server restart.
function loopsApiKey(): string {
  return (process.env.LOOPS_API_KEY ?? '').trim()
}

function addToAudience(): boolean {
  return /^(1|true|yes)$/i.test(process.env.LOOPS_ADD_TO_AUDIENCE ?? '')
}

export function isLoopsConfigured(): boolean {
  return loopsApiKey().length > 0
}

export class LoopsError extends Error {
  status: number
  /** True when a retry could plausibly help (network, timeout, 5xx, 429). */
  retryable: boolean
  constructor(message: string, status: number, retryable = false) {
    super(message)
    this.name = 'LoopsError'
    this.status = status
    this.retryable = retryable
  }
}

export interface LoopsSendOptions {
  to: string
  /** Published transactional template ID from the Loops dashboard. */
  templateId: string
  /** Values for the data variables declared on the template. */
  dataVariables: Record<string, string | number>
  /** Label used in delivery logs, e.g. 'otp' / 'reset' / 'invite'. */
  kind?: string
}

interface LoopsResponse {
  success?: boolean
  message?: string
  error?: { path?: string; message?: string; reason?: string }
}

// One fast retry pass, then a slightly longer one — enough to ride out a
// blip without making the caller wait. Total added worst-case latency
// before the SMTP fallback kicks in: ~1.3s.
const RETRY_DELAYS_MS = [400, 900]
const SEND_TIMEOUT_MS = 10_000

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Send one transactional email through Loops. Throws LoopsError on failure. */
export async function sendLoopsTransactional({
  to,
  templateId,
  dataVariables,
  kind = 'email',
}: LoopsSendOptions): Promise<void> {
  const apiKey = loopsApiKey()
  if (!apiKey) throw new LoopsError('LOOPS_API_KEY is not configured', 0)

  // A fresh idempotency key per logical send: retrying the same send (or a
  // racing duplicate request) can never deliver the email twice — Loops
  // returns the original result for a repeated key within 24h.
  const idempotencyKey = crypto.randomUUID()
  const started = Date.now()
  let lastError: LoopsError = new LoopsError('Loops send failed', 0)

  for (let attempt = 1; attempt <= RETRY_DELAYS_MS.length + 1; attempt++) {
    try {
      const res = await fetch(`${LOOPS_API_BASE()}/v1/transactional`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${apiKey}`,
          'content-type': 'application/json',
          'idempotency-key': idempotencyKey,
        },
        body: JSON.stringify({
          email: to,
          transactionalId: templateId,
          dataVariables,
          ...(addToAudience() ? { addToAudience: true } : {}),
        }),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      })

      const body = (await res.json().catch(() => ({}))) as LoopsResponse

      if (res.ok && body.success) {
        console.log(`[loops] ${kind} -> ${to} accepted in ${Date.now() - started}ms (attempt ${attempt})`)
        return
      }

      // 400/404 bodies carry a human-readable reason — surface it verbatim so
      // template problems (unpublished, missing variables) are debuggable.
      const detail = body.message ?? body.error?.message ?? body.error?.reason ?? `HTTP ${res.status}`
      // 4xx (except 429) is a permanent configuration problem — retrying
      // cannot fix it and only delays the SMTP fallback.
      const permanent = res.status >= 400 && res.status < 500 && res.status !== 429
      throw new LoopsError(`Loops send failed: ${detail}`, res.status, !permanent)
    } catch (err) {
      if (err instanceof LoopsError) {
        if (!err.retryable) throw err
        lastError = err
      } else {
        // Network failure / timeout — always worth one more attempt.
        const reason = err instanceof Error ? err.message : String(err)
        lastError = new LoopsError(`Loops request failed: ${reason}`, 0, true)
      }
      if (attempt <= RETRY_DELAYS_MS.length) {
        console.warn(`[loops] ${kind} -> ${to} attempt ${attempt} failed (${lastError.message}); retrying…`)
        await sleep(RETRY_DELAYS_MS[attempt - 1])
      }
    }
  }

  throw lastError
}

// ---------------------------------------------------------------------------
// Template configuration
// ---------------------------------------------------------------------------

/**
 * Resolve the Loops template ID for an email kind, or null when that kind
 * has no template configured (the mailer then falls back to SMTP).
 */
export function loopsTemplateId(kind: 'otp' | 'reset' | 'invite'): string | null {
  const map: Record<typeof kind, string | undefined> = {
    otp: process.env.LOOPS_TEMPLATE_OTP,
    reset: process.env.LOOPS_TEMPLATE_RESET,
    invite: process.env.LOOPS_TEMPLATE_INVITE,
  }
  const id = (map[kind] ?? '').trim()
  return id.length > 0 ? id : null
}

/**
 * True when Loops should handle this email kind. Requires both the API key
 * and the per-kind template ID — a partially configured kind stays on SMTP.
 */
export function loopsHandles(kind: 'otp' | 'reset' | 'invite'): boolean {
  return isLoopsConfigured() && loopsTemplateId(kind) !== null
}
