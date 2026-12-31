import { strict as assert } from 'node:assert'
import { usdc, core, amount, supply, hex, word, reader, checkCode, checkCurrent, urls } from '../hub-usdc.mjs'

const withdrawal = {
  height: 24730299,
  hash: '0xf1605c665ccdd80b92e49b5d6b1703e74f7c234adae89a32e97f240969ac7811',
  tx: '0xa424f21d45e72ed326d2c6b80d5acb606bebe58c4b347d6e730162c767b83867',
}

// Public return layouts are in ../sec-09/test/Kylix.sol.
async function snapshot(read, owner, height) {
  async function words(to, data, count) {
    const raw = await read('eth_call', { to, data }, hex(height))
    assert.match(raw, /^0x[0-9a-f]+$/)
    assert.equal(raw.length, 2 + 64 * count, 'ABI length')
    return raw.slice(2).match(/.{64}/g).map(x => BigInt('0x' + x))
  }
  const balance = async address => (await words(usdc, '0x70a08231' + word(address), 1))[0]
  const wallet = await balance(owner)
  const held = await balance(core)
  const position = await words(core, '0xb33dc190' + word(owner) + word(usdc), 4)
  const pool = await words(core, '0xbbe4f6db' + word(usdc), 34)
  const [cash, reserves, buffer, debt, shares, , index] = pool.slice(23)
  return { wallet, held, position, cash, reserves, buffer, debt, shares, index }
}

async function observe(url) {
  const read = reader(url)
  assert.equal(await read('eth_chainId'), hex(420420419), 'Hub mainnet')
  const tip = await read('eth_getBlockByNumber', 'finalized', false)
  assert.match(tip.number, /^0x[0-9a-f]+$/)
  assert.ok(BigInt(tip.number) >= withdrawal.height, 'finalized height')
  await checkCurrent(read, tip)
  const observations = []
  for (const { height, tx, hash } of [supply, withdrawal]) {
    const block = await read('eth_getBlockByNumber', hex(height), false)
    const parent = await read('eth_getBlockByNumber', hex(height - 1), false)
    assert.equal(block.number, hex(height))
    assert.equal(block.hash, hash)
    assert.deepEqual(block.transactions, [tx])
    assert.equal(parent.number, hex(height - 1))
    assert.match(parent.hash, /^0x[0-9a-f]{64}$/)
    assert.equal(parent.hash, block.parentHash)
    await checkCode(read, block.number)
    const transaction = await read('eth_getTransactionByHash', tx)
    const receipt = await read('eth_getTransactionReceipt', tx)
    assert.match(transaction.from, /^0x[0-9a-f]{40}$/)
    const before = await snapshot(read, transaction.from, height - 1)
    const after = await snapshot(read, transaction.from, height)
    observations.push({ transaction, receipt, before, after })
  }
  console.log('Read Hub through finalized height', BigInt(tip.number).toString())
  return observations
}

function verify(observations) {
  const owner = observations[0].transaction.from
  for (const [i, expected] of [supply, withdrawal].entries()) {
    const { transaction, receipt, before, after } = observations[i]
    const deposit = i === 0
    assert.equal(transaction.hash, expected.tx)
    assert.equal(transaction.value, '0x0')
    assert.equal(receipt.transactionHash, expected.tx)
    assert.equal(receipt.status, '0x1', 'successful receipt')
    for (const record of [transaction, receipt]) {
      assert.equal(record.blockNumber, hex(expected.height))
      assert.equal(record.blockHash, expected.hash)
      assert.equal(record.from, owner)
      assert.equal(record.to, core)
    }
    assert.match(transaction.input, deposit ? /^0x2ca84316[a-f0-9]{256}$/ : /^0x0bd0ca9a[a-f0-9]{320}$/)
    assert.equal(transaction.input.slice(10, 138), word(usdc) + word(amount), 'asset and amount')
    const logs = receipt.logs.filter(l => l.address === usdc && l.topics[0] === supply.event)
    assert.equal(logs.length, 1)
    const [log] = logs
    const pair = deposit ? [owner, core] : [core, owner]
    assert.deepEqual(log.topics, [supply.event, ...pair.map(a => '0x' + word(a))], 'transfer direction')
    assert.equal(log.data, '0x' + word(amount))
    assert.equal(log.removed, false)
    assert.equal(log.blockHash, expected.hash)
    assert.equal(log.transactionHash, expected.tx)

    const delta = deposit ? amount : -amount
    assert.equal(after.wallet - before.wallet, -delta, 'wallet movement')
    assert.equal(after.held - before.held, delta, 'contract movement')
    assert.equal(after.cash - before.cash, delta, 'pool cash')
    assert.equal(after.index, before.index, 'unchanged supply index')
    assert.ok(before.index > 0n)
    for (const state of [before, after]) {
      assert.equal(state.debt, 0n, 'pool debt')
      assert.equal(state.position[1], 0n, 'wallet debt')
    }
    assert.equal(after.reserves, before.reserves)
    assert.equal(after.buffer, before.buffer)
    // The public SEC-09 convention is raw units = shares * index / 10^36.
    const numerator = amount * 10n ** 36n
    const change = deposit ? numerator / before.index : -((numerator + before.index - 1n) / before.index)
    assert.equal(after.position[0] - before.position[0], change, 'wallet shares')
    assert.equal(after.shares - before.shares, change, 'pool shares')
  }
}

const evidence = await observe(urls[0])
verify(evidence)
if (urls.length === 2) {
  const second = await observe(urls[1])
  verify(second)
  assert.deepEqual(second, evidence, 'two-endpoint agreement')
}
const changes = [
  ['wallet movement', e => { e[0].after.wallet++ }],
  ['contract movement', e => { e[1].after.held-- }],
  ['pool cash', e => { e[0].after.cash++ }],
  ['wallet shares', e => { e[1].after.position[0]++ }],
  ['pool shares', e => { e[0].after.shares-- }],
]
for (const [reason, change] of changes) {
  const copy = structuredClone(evidence)
  change(copy)
  assert.throws(() => verify(copy), error => error.code === 'ERR_ASSERTION' && error.message.split('\n')[0] === reason)
}
for (const { receipt, before, after } of evidence) {
  console.log('Block', BigInt(receipt.blockNumber).toString(), 'raw USDC change in pool cash', String(after.cash - before.cash),
    'wallet share change', String(after.position[0] - before.position[0]))
}
console.log('PASSED: two historical USDC movements only,', urls.length, 'RPC endpoint(s),', changes.length, 'altered copies rejected')
