// A busy server or a gateway can fail without passing the question on. If the body holds an RPC answer, it did answer.
export async function noAnswer(response) {
  if (response.status !== 429 && response.status < 500) return false
  let body
  try { body = JSON.parse(await response.text()) } catch { return true }
  return !(body && typeof body === 'object' && ('error' in body || 'result' in body))
}

// Read-only access to one Hub RPC chosen by the reader. A redirect stops the request.
// A lost connection, a timeout or an HTTP 429 or 5xx without an answer is asked again. Every answer counts, also an error or an empty one.
export function rpcSource(url, { timeoutMs = 20000, attempts = 3, pause = 2000 } = {}) {
  const once = async (method, params) => {
    const response = await fetch(url, {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(timeoutMs),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
    })
    if (response.status !== 200) throw Object.assign(new Error(`RPC answered ${response.status}${response.headers.get('location') ? ` with Location ${response.headers.get('location')}` : ''}`), { lost: await noAnswer(response) })
    const body = await response.json()
    if (body.error || !('result' in body)) throw new Error(`RPC refused ${method}: ${body.error?.message ?? 'no result'}`)
    return body.result
  }
  return async (method, params = []) => {
    for (let attempt = 1; ; attempt++) {
      try { return await once(method, params) } catch (error) {
        const lost = error.lost || error.name === 'TimeoutError' || (error instanceof TypeError && error.message === 'fetch failed')
        if (!lost || attempt === attempts) throw error
        await new Promise(done => setTimeout(done, pause))
      }
    }
  }
}
