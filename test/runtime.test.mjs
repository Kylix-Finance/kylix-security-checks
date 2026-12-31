import assert from 'node:assert/strict'
import test from 'node:test'
import { snapshot } from '../src/deployment.mjs'
import { rpcSource } from '../src/rpc.mjs'
import { newestBlock, runtimeAt } from '../src/runtime.mjs'

const hash = '0x' + 'ab'.repeat(32), version = { specName: 'statemint', specVersion: 1 }
const run = (answers, attempts = 3) => {
  let calls = 0
  return runtimeAt(async () => { const next = answers[calls++]; if (next instanceof Error) throw next; return next }, 5, { attempts, pause: 0 })
    .then(value => ({ value, calls }), error => ({ error, calls }))
}

test('only a block that a server does not know yet is asked again', async () => {
  const late = new Error('RPC refused state_getRuntimeVersion: Client error: Api called for an unknown Block: Header was not found')
  assert.deepEqual(await run([null, hash, late, hash, version]), { value: version, calls: 5 })
  assert.equal((await run([hash, new Error('RPC answered 500'), hash, version])).calls, 2)
  assert.equal((await run(['0x12', hash, version])).calls, 1)
  const other = await run([hash, late, '0x' + 'cd'.repeat(32), version])
  assert.match(other.error.message, /different Hub blocks/)
  assert.equal(other.calls, 3)
  assert.match((await run([null, null, null, hash, version])).error.message, /Could not find/)
})

test('the assessment asks again after a lost connection only', async t => {
  const timeout = Object.assign(new Error('timed out'), { name: 'TimeoutError' })
  const ok = body => ({ status: 200, json: async () => body })
  const ask = async list => {
    let calls = 0
    t.mock.method(globalThis, 'fetch', async () => { const next = list[calls++]; if (next instanceof Error) throw next; return next })
    try { return { value: await rpcSource('https://example.invalid', { pause: 0 })('m'), calls } } catch (error) { return { error, calls } } finally { t.mock.restoreAll() }
  }
  const headers = new Headers()
  for (const lost of [timeout, new TypeError('fetch failed'), { status: 503, headers, text: async () => '<html>' }, { status: 429, headers, text: async () => '' }]) {
    assert.deepEqual(await ask([lost, ok({ result: '0x1' })]), { value: '0x1', calls: 2 })
  }
  const said = body => ({ headers, text: async () => JSON.stringify(body) })
  for (const wrong of [ok({ error: { message: 'no' } }), ok({}), { status: 302, headers },
    ...[429, 500, 503].flatMap(status => [{ status, ...said({ error: { message: 'execution reverted' } }) }, { status, ...said({ result: '0x2' }) }])]) {
    const { error, calls } = await ask([wrong, ok({ result: '0x1' })])
    assert.ok(error)
    assert.equal(calls, 1)
  }
  assert.deepEqual(await ask([ok({ result: null }), ok({ result: '0x1' })]), { value: null, calls: 1 })
  assert.equal((await ask([timeout, timeout, timeout, ok({ result: '0x1' })])).calls, 3)
})

test('two values from one answer are read once', async () => {
  const word = n => n.toString(16).padStart(64, '0')
  const read = { category: 'risk-limits', kind: 'call', to: '0x1', address: '0x1', data: '0x2' }
  let calls = 0
  const rpc = async method => {
    if (method === 'eth_chainId') return '0x1'
    if (method === 'eth_getBlockByNumber') return { number: '0x5', timestamp: '0x6', hash: '0xaa' }
    calls++
    return '0x' + word(calls) + word(calls)
  }
  const { components } = await snapshot(rpc, { chainId: 1, reads: [{ ...read, component: 'a', words: [0, 1] }, { ...read, component: 'b', words: [1, 1] }] })
  assert.equal(calls, 1)
  assert.equal(components.a.value, components.b.value)
})

test('the end of a run is never older than a block already read', async () => {
  const end = answers => { let i = 0; return newestBlock(async () => answers[i++], 100, { attempts: 2, pause: 0 }) }
  assert.equal(await end(['0x64']), 100)
  assert.equal(await end(['0x46', '0x65']), 101)
  await assert.rejects(end(['0x46', '0x46']), /older/)
  for (const wrong of [null, '', '0x', 100, '0xffffffffffffffff']) await assert.rejects(end([wrong]), /Could not read/)
})
