// Historical observation only. No transaction submission or wallet access.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'

const usdc = '0x0000053900000000000000000000000001200000'
const core = '0xa6baaabb945fd417928c408f0572e02ef5089131'
const implementation = '0xb043d2a2e20ea447e86d78203e5f3181b5f1264b'
const slot = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc'
const amount = 100000n
const approval = {
  height: 24730186,
  hash: '0x9d8b7780ca28a7c36a169725b0d80d29ea6d923b7b337428e89ae980ae25390d',
  tx: '0x5a35cb7b5df08a111aab6550ae301cd4a3ce1936cb8a96b0f260142a42778ba8',
  event: '0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925',
}
const supply = {
  height: 24730225,
  hash: '0xf29c67ca77726287d4992996683d4bc3c4800ad120fc764a13964a9fd7312ef6',
  tx: '0x1a7ab3225860a79ddc0305ca6fb4ff5b4065d1117938c58cabd539a3b559a08b',
  event: '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef',
}
const hex = n => '0x' + n.toString(16)
const word = n => BigInt(n).toString(16).padStart(64, '0')
const sha = b => createHash('sha256').update(b).digest('hex')
const manifest = readFileSync(new URL('../../reports/HUB-R0001/data/manifest.json', import.meta.url))
assert.equal(sha(manifest), '63968178b5ed9826a34f9e50eb3bbe2ff573d9c90cf51360ee76fc7482685c26')
const { release } = JSON.parse(manifest)

function reader(url) {
  return async (method, ...params) => {
    const response = await fetch(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    })
    assert.equal(response.status, 200, method)
    const reply = await response.json()
    assert.ok(reply.id === 1 && reply.jsonrpc === '2.0' && !reply.error && reply.result != null, method)
    return reply.result
  }
}

async function checkCode(read, block) {
  for (const [address, component] of [[core, 'code-lending-core'], [implementation, 'code-lending-core-implementation']]) {
    const code = await read('eth_getCode', address, block)
    assert.match(code, /^0x([a-f0-9]{2})+$/)
    assert.equal(sha(Buffer.from(code.slice(2), 'hex')), release.find(c => c.component === component).value, component)
  }
  assert.equal(await read('eth_getStorageAt', core, slot, block), '0x' + word(implementation), 'Core implementation')
}

async function observe(url) {
  const read = reader(url)
  assert.equal(await read('eth_chainId'), hex(420420419), 'Hub mainnet')
  const tip = await read('eth_getBlockByNumber', 'finalized', false)
  assert.match(tip.number, /^0x[0-9a-f]+$/)
  assert.ok(BigInt(tip.number) >= supply.height, 'finalized height')
  await checkCode(read, tip.number)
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
  console.log('Core matches HUB-R0001 at supply and finalized block', BigInt(tip.number).toString())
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

const urls = ['https://eth-rpc.polkadot.io']
if (process.env.HUB_SECOND_RPC) {
  const second = new URL(process.env.HUB_SECOND_RPC)
  assert.ok(second.protocol === 'https:' && second.hostname !== new URL(urls[0]).hostname, 'use another HTTPS provider')
  urls.push(second.href)
}
const evidence = await observe(urls[0])
verify(evidence)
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
console.log('PASSED: historical SEC-12 observation only,', urls.length, 'RPC endpoint(s),', changes.length, 'altered copies rejected')
