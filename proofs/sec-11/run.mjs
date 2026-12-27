import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fixture } from '../accounting.mjs'
import { files } from '../sec-09/hub.mjs'
import { current, execution } from '../governance.mjs'
import { core, usdc, word, reader, urls, checkCode } from '../hub-usdc.mjs'

const upgrade = {
  height: 24346966,
  native: '0x253bbbaf61f48ced088026971caca7a71a4b04dcb29a9ed4d2dee885a41e060c',
  tx: '0x5ddf7c1eddeb74d31e762b1799e3e25df0ad7d5ed9034c5c7c9ec80558672446',
  evm: '0xc75eba043e962ba248900cef3461af78e9efee61fffe21e176c0cd7e0a8969c3',
  operation: '0x1244773ba76268f8d79373359e24fc50256ea8c6fbaad3a881daa9e7feb0b9bd',
  method: 'upgradeToAndCall(address,bytes)',
}
const old = '0xc2640c0dd116bd2307776508bc15e9877f29709c'
const assets = [usdc, '0x000007c000000000000000000000000001200000', '0x0']
const previous = JSON.parse(readFileSync(new URL('previous.json', import.meta.url)))
const policy = JSON.parse(readFileSync(new URL('../../policy/hub-deployment.json', import.meta.url)))
const slot = policy.reads.find(r => r.component === 'core-active-implementation').slot

async function state(read, tag) {
  const call = (data, to = core) => read('eth_call', { to, data }, tag)
  const result = {}
  for (const name of ['core-authorities', 'core-guardians', 'core-pause-mode', 'core-oracle-router']) {
    result[name] = await call(policy.reads.find(r => r.component === name).data)
    assert.match(result[name], /^0x([0-9a-f]{64})+$/)
  }
  for (const asset of assets) {
    const pool = await call('0xbbe4f6db' + word(asset))
    assert.match(pool, /^0x[0-9a-f]{2176}$/)
    const words = pool.slice(2).match(/.{64}/g)
    assert.deepEqual(words.slice(23, 28), Array(5).fill(word(0)), 'empty pool ledger')
    result[asset] = pool
    const balance = asset === '0x0' ? await read('eth_getBalance', core, tag) : await call('0x70a08231' + word(core), asset)
    assert.equal(BigInt(balance), asset === '0x0' ? 0n : 10000n)
    result[asset + '-balance'] = balance
  }
  return result
}

let reference
for (const url of urls) await current(reader(url))
await execution(upgrade, async (read, before, after) => {
  assert.equal(await read('eth_getStorageAt', core, slot, before), '0x' + word(old))
  assert.equal(await read('eth_getCode', core, before), files.proxy)
  await checkCode(read, after)
  assert.equal(previous.length, 10)
  assert.ok(previous.some(x => x.address === old))
  files.old = '0x' + word(old)
  files.previous = '0x' + previous.map(x => word(x.address)).join('')
  for (const [i, entry] of previous.entries()) {
    const code = await read('eth_getCode', entry.address, before)
    assert.match(code, /^0x([0-9a-f]{2})+$/)
    assert.equal(createHash('sha256').update(Buffer.from(code.slice(2), 'hex')).digest('hex'), entry.sha256)
    files['previous-' + i] = code
  }
  const prior = await state(read, before)
  const later = await state(read, after)
  assert.deepEqual(later, prior, 'historical state')
  if (reference) assert.deepEqual(prior, reference, 'provider agreement')
  reference = prior
  for (const key of ['core-guardians', usdc, usdc + '-balance']) {
    const altered = { ...later, [key]: '0x' + word(1) }
    assert.throws(() => assert.deepEqual(altered, prior, 'historical state'), { code: 'ERR_ASSERTION' })
  }
})
fixture('UpgradeTest', ['sec-05/Deposit.t.sol', 'sec-11/Upgrade.t.sol'], ['test_fundedUpgrade'])
console.log('PASSED: empty Hub pools and funded local positions compared across the upgrade')
