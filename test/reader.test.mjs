import assert from 'node:assert/strict'
import test from 'node:test'
import { finalizedHeader, reader } from '../proofs/hub-usdc.mjs'

const answer = body => ({ status: 200, json: async () => ({ jsonrpc: '2.0', id: 1, ...body }) })
async function replies(t, list, use) {
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => {
    const next = list[calls++]
    if (next instanceof Error) throw next
    return next
  })
  t.mock.method(globalThis, 'setTimeout', done => { queueMicrotask(done) })
  t.mock.method(AbortSignal, 'timeout', () => undefined)
  try { return { value: await use(reader('https://example.invalid')), calls } } catch (error) { return { error, calls } } finally { t.mock.restoreAll() }
}
const code = read => read('eth_getCode')

test('a lost connection is repeated, but an error or empty answer from a server counts', async t => {
  for (const lost of [new TypeError('fetch failed'), { status: 503, text: async () => '' }, { status: 429, text: async () => '' }]) {
    assert.deepEqual(await replies(t, [lost, answer({ result: '0x1' })], code), { value: '0x1', calls: 2 })
  }
  for (const wrong of [answer({ result: null }), answer({ error: { code: 3, message: 'execution reverted' } }), { status: 404 }, { status: 500, text: async () => '{"error":{"message":"execution reverted"}}' }]) {
    const { error, calls } = await replies(t, [wrong, answer({ result: '0x1' })], code)
    assert.ok(error)
    assert.equal(calls, 1)
  }
  assert.equal((await replies(t, [answer({ result: '0x0' })], code)).value, '0x0')
  assert.equal((await replies(t, Array(4).fill({ status: 502, text: async () => '<html>' }), code)).calls, 4)
})

test('only the newest finalized header is asked again after an empty answer', async t => {
  const head = answer({ result: '0xaa' }), header = answer({ result: { number: '0x1' } })
  assert.equal((await replies(t, [head, answer({ result: null }), head, header], finalizedHeader)).calls, 4)
  assert.equal((await replies(t, [head, answer({ error: { code: 1 } }), head, header], finalizedHeader)).calls, 2)
  assert.equal((await replies(t, [answer({ result: null }), head, header], finalizedHeader)).calls, 1)
  assert.equal((await replies(t, [head, answer({}), head, header], finalizedHeader)).calls, 2)
  assert.ok((await replies(t, Array(5).fill([head, answer({ result: null })]).flat(), finalizedHeader)).error)
})
