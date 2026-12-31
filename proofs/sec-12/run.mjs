import { checkPlans } from './plans.mjs'
import { strict as assert } from 'node:assert'
import { usdc, core, amount, approval, supply, hex, word, reader, checkCode, checkCurrent, urls } from '../hub-usdc.mjs'

async function observe(url) {
  const read = reader(url)
  assert.equal(await read('eth_chainId'), hex(420420419), 'Hub mainnet')
  const tip = await read('eth_getBlockByNumber', 'finalized', false)
  assert.match(tip.number, /^0x[0-9a-f]+$/)
  assert.ok(BigInt(tip.number) >= supply.height, 'finalized height')
  await checkCurrent(read, tip)
  await checkCode(read, hex(supply.height))
  const actions = []
  for (const { height, tx } of [approval, supply]) {
    const block = await read('eth_getBlockByNumber', hex(height), false)
    const before = await read('eth_getBlockByNumber', hex(height - 1), false)
    const transaction = await read('eth_getTransactionByHash', tx)
    const receipt = await read('eth_getTransactionReceipt', tx)
    actions.push({ block, before, transaction, receipt })
  }
  const owner = actions[0].transaction.from
  assert.match(owner, /^0x[a-f0-9]{40}$/)
  async function token(data, height) {
    const result = await read('eth_call', { to: usdc, data }, hex(height))
    assert.match(result, /^0x[a-f0-9]{64}$/)
    return BigInt(result)
  }
  const allowances = []
  for (const { height } of [approval, supply]) {
    for (const n of [height - 1, height]) allowances.push(await token('0xdd62ed3e' + word(owner) + word(core), n))
  }
  const balances = []
  for (const account of [owner, core]) {
    const data = '0x70a08231' + word(account)
    balances.push([await token(data, supply.height - 1), await token(data, supply.height)])
  }
  console.log('Core matches HUB-R0001 at supply and the current release at finalized block', BigInt(tip.number).toString())
  return { actions, allowances, balances }
}

function verify({ actions, allowances, balances }) {
  const owner = actions[0].transaction.from
  for (const [i, expected] of [approval, supply].entries()) {
    const { block, before, transaction, receipt } = actions[i]
    assert.equal(block.hash, expected.hash, 'block hash')
    assert.equal(block.number, hex(expected.height), 'height')
    assert.equal(before.number, hex(expected.height - 1), 'prior height')
    assert.match(before.hash, /^0x[a-f0-9]{64}$/)
    assert.equal(block.parentHash, before.hash, 'parent')
    assert.deepEqual(block.transactions, [expected.tx], 'block transaction')
    assert.equal(transaction.hash, expected.tx, 'transaction')
    assert.equal(transaction.value, '0x0', 'native value')
    assert.equal(receipt.transactionHash, expected.tx, 'receipt')
    assert.equal(receipt.status, '0x1', 'success')
    for (const record of [transaction, receipt]) {
      assert.equal(record.from, owner, 'owner')
      assert.equal(record.to, i === 0 ? usdc : core, 'target')
      assert.equal(record.blockNumber, block.number, 'record height')
      assert.equal(record.blockHash, block.hash, 'record block')
    }
    if (i === 0) {
      assert.equal(transaction.input, '0x095ea7b3' + word(core) + word(amount), 'approval input')
    } else {
      assert.match(transaction.input, /^0x2ca84316[a-f0-9]{256}$/)
      assert.equal(transaction.input.slice(10, 138), word(usdc) + word(amount), 'supply asset and amount')
    }
    const logs = receipt.logs.filter(log => log.address === usdc && log.topics[0] === expected.event)
    assert.equal(logs.length, 1, 'token event count')
    const [log] = logs
    assert.equal(log.removed, false, 'removed event')
    assert.equal(log.transactionHash, expected.tx, 'event transaction')
    assert.equal(log.blockHash, block.hash, 'event block')
    assert.deepEqual(log.topics, [expected.event, '0x' + word(owner), '0x' + word(core)], 'event participants')
    assert.equal(log.data, '0x' + word(amount), 'event amount')
  }
  assert.deepEqual(allowances, [0n, amount, amount, 0n], 'allowance sequence')
  const [[start, end], [held, received]] = balances
  assert.equal(start - end, amount, 'wallet debit')
  assert.equal(received - held, amount, 'Core credit')
}

const evidence = await observe(urls[0])
verify(evidence)
checkPlans(evidence.actions[0].transaction)
if (urls.length === 2) {
  const other = await observe(urls[1])
  verify(other)
  assert.deepEqual(other.allowances, evidence.allowances)
  assert.deepEqual(other.balances, evidence.balances)
  for (const i of [0, 1]) assert.deepEqual(other.actions[i].receipt, evidence.actions[i].receipt)
}

// Each altered copy must fail at the intended assertion.
const changes = [
  ['approval input', e => { e.actions[0].transaction.input = '0x095ea7b3' + word(usdc) + word(amount) }],
  ['event amount', e => { e.actions[1].receipt.logs.find(l => l.address === usdc && l.topics[0] === supply.event).data = '0x' + word(amount - 1n) }],
  ['allowance sequence', e => { e.allowances[3] = 1n }],
  ['wallet debit', e => { e.balances[0][1]-- }],
  ['Core credit', e => { e.balances[1][1]++ }],
]
for (const [reason, change] of changes) {
  const copy = structuredClone(evidence)
  change(copy)
  assert.throws(() => verify(copy), error => error.code === 'ERR_ASSERTION' && error.message.split('\n')[0] === reason)
}
console.log('USDC allowance in raw units:', evidence.allowances.join(' -> '))
console.log('PASSED: historical SEC-12 observation and recorded plans,', urls.length, 'RPC endpoint(s),', changes.length, 'altered Hub copies rejected')
