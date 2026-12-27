import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { usdc, core, amount, word } from '../hub-usdc.mjs'

const usdt = '0x000007c000000000000000000000000001200000'
const inputs = [0, 40000, 100000, 150000]
const load = path => JSON.parse(readFileSync(new URL(path, import.meta.url)))
const release = load('../sec-22/record.json')

function verify(rows, approval) {
  assert.equal(rows.length, 8)
  for (const [i, row] of rows.entries()) {
    const token = i < 4 ? usdc : usdt
    const starting = BigInt(inputs[i % 4])
    assert.equal(row.asset, token)
    assert.equal(row.before, Number(starting))
    assert.equal(row.amount, Number(amount))
    assert.equal(row.value, '0')
    if (starting < amount) {
      assert.equal(row.to, token, 'approval token')
      assert.equal(row.data, '0x095ea7b3' + word(core) + word(amount), 'approval spender and amount')
    } else {
      assert.equal(row.to, core, 'supply target')
      assert.match(row.data, /^0x2ca84316[a-f0-9]{256}$/)
      assert.equal(row.data.slice(10, 138), word(token) + word(amount), 'supply token and amount')
    }
    // Only the USDt planner returns an estimate. The historical USDC
    // allowance comes from independent token reads in run.mjs.
    const remaining = starting < amount ? 0n : starting - amount
    assert.equal(row.remaining, token === usdt ? String(remaining) : null, 'remaining estimate')
  }
  assert.equal(rows[0].data, approval.input, 'recorded approval')
  assert.equal(rows[0].to, approval.to, 'recorded token')
}

export function checkPlans(approval) {
  assert.equal(release.source, '1c7f53b5db34b7d485890a642e58cb87a7d15552', 'planner revision')
  assert.equal(release.committedLock, '8fc30771ff0dc2914854f029acfd026edc9361dcefa0454cb2e3426e47a1e62e', 'planner lock')
  const rows = load('plans.json')
  verify(rows, approval)
  const changes = [
    ['approval token', copy => { copy[0].to = usdt }],
    ['approval spender and amount', copy => { copy[1].data = '0x095ea7b3' + word(core) + word(60000) }],
    ['remaining estimate', copy => { copy[7].remaining = '0' }],
  ]
  for (const [reason, change] of changes) {
    const copy = structuredClone(rows)
    change(copy)
    assert.throws(() => verify(copy, approval), e => e.code === 'ERR_ASSERTION' && e.message.split('\n')[0] === reason)
  }
  console.log('Eight recorded Rust wallet plans matched. Three altered plans rejected.')
}
