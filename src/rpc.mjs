// Read-only access to one Hub RPC chosen by the reader. A redirect stops the request.
export function rpcSource(url, { timeoutMs = 20000 } = {}) {
  return async (method, params = []) => {
    const response = await fetch(url, {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(timeoutMs),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
    })
    if (response.status !== 200) throw new Error(`RPC answered ${response.status}${response.headers.get('location') ? ` with Location ${response.headers.get('location')}` : ''}`)
    const body = await response.json()
    if (body.error || !('result' in body)) throw new Error(`RPC refused ${method}: ${body.error?.message ?? 'no result'}`)
    return body.result
  }
}
