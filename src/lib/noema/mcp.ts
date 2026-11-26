// NOEMA MCP connectivity — lightweight JSON-RPC "initialize" handshake used
// to check whether a registered MCP server endpoint is reachable, plus URL
// validation for registration.

export interface McpCheckResult {
  status: 'connected' | 'error'
  error: string | null
}

/** Accept only well-formed absolute http(s) URLs (no other schemes). */
export function isHttpUrl(value: string): boolean {
  if (!/^https?:\/\//i.test(value)) return false
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

/** Probe an MCP endpoint with an `initialize` JSON-RPC request (8s timeout). */
export async function checkMcpEndpoint(url: string): Promise<McpCheckResult> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'noema', version: '1.0.0' },
        },
      }),
      signal: AbortSignal.timeout(8000),
    })
    if (res.ok) return { status: 'connected', error: null }
    return { status: 'error', error: `HTTP ${res.status} ${res.statusText}`.slice(0, 200) }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Connection failed'
    return { status: 'error', error: message.slice(0, 200) }
  }
}
