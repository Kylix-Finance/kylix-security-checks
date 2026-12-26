import test from 'node:test'
import assert from 'node:assert/strict'
import { decodePayload, encodeCall, encodePayload, handoff, HUB_GENESIS } from '../src/anchor.mjs'
import { collect, verifyOrder, verifyReceipt } from '../src/receipt.mjs'
import { digest } from '../src/canonical.mjs'
import { alice, bob, bundleFor, policy, real } from './synthetic-block.mjs'

const expected = { purpose: 'SCOPE', campaignId: 'HUB-SYNTHETIC-PILOT', digest: 'ab'.repeat(32) }
const payload = (over = {}) => encodePayload({ genesis: HUB_GENESIS, ...expected, ...over })
const check = (bundle, want = expected, p = policy) => verifyReceipt(bundle, p, want)

test('the record format is closed and names Hub', () => {
  assert.deepEqual(decodePayload(payload()), { genesis: HUB_GENESIS, ...expected })
  for (const over of [{ purpose: 'OTHER' }, { campaignId: 'lower' }, { campaignId: 'A'.repeat(49) }, { digest: 'AB'.repeat(32) }, { genesis: '0'.repeat(64) }]) assert.throws(() => payload(over))
  assert.throws(() => decodePayload(payload() + '\n'))
  const call = encodeCall(payload())
  assert.equal(Buffer.from(call.slice(10), 'hex').toString(), payload())
  assert.equal(call.slice(2), bundleFor(payload()).extrinsic.slice(-call.length + 2))
  const h = handoff({ purpose: 'SCOPE', campaignId: 'X', bytes: 'abc', publisher: alice.address, feeCeiling: '0.01 DOT' })
  assert.ok(h.payload.endsWith(digest('abc')))
})
test('a valid finalized record from the approved publisher matches', () => {
  const out = check(bundleFor(payload()))
  assert.equal(out.reason, null); assert.equal(out.status, 'match'); assert.equal(out.block.number, 2000)
})
test('wrong chain, account, purpose, campaign or digest never match', () => {
  assert.match(check({ ...bundleFor(payload()), genesis: `0x${'1'.repeat(64)}` }).reason, /chain/)
  assert.match(check(bundleFor(payload(), { signer: bob })).reason, /approved publisher/)
  assert.match(check(bundleFor(payload(), { number: 999 })).reason, /approved publisher/)
  const ended = { ...policy, publishers: [{ ...policy.publishers[0], untilBlock: 1999 }] }
  assert.match(check(bundleFor(payload()), expected, ended).reason, /approved publisher/)
  assert.match(check(bundleFor(payload({ purpose: 'REPORT' }))).reason, /purpose/)
  assert.match(check(bundleFor(payload({ campaignId: 'OLDER' }))).reason, /campaignId/)
  assert.match(check(bundleFor(payload({ digest: 'cd'.repeat(32) }))).reason, /digest/)
})
test('a digest inside another call, a failed call or a changed event never matches', () => {
  assert.match(check(bundleFor(payload(), { call: 'remark' })).reason, /direct signed remark/)
  assert.match(check(bundleFor(`note ${payload()}`)).reason, /KYLIX-SEC-V1/)
  assert.match(check(bundleFor(payload(), { success: false })).reason, /did not succeed/)
  assert.match(check(bundleFor(payload(), { eventHash: '0'.repeat(64) })).reason, /event/)
  assert.match(check(bundleFor(payload(), { eventSender: bob })).reason, /event/)
  const moved = bundleFor(payload()); moved.extrinsicIndex = 1
  assert.match(check(moved).reason, /did not succeed/)
})
test('an unfinalized or replaced block, a changed header and a forged signature never match', () => {
  const early = { ...bundleFor(payload()), finalizedNumber: 1999 }
  assert.deepEqual([check(early).status, /not finalized/.test(check(early).reason)], ['unknown', true])
  assert.match(check({ ...bundleFor(payload()), canonicalHash: real.blockHash }).reason, /canonical/)
  const header = bundleFor(payload()); header.header = { ...header.header, number: '0x7d1' }
  assert.match(check(header).reason, /header/)
  const forged = bundleFor(payload()), other = bundleFor(payload({ digest: 'cd'.repeat(32) }))
  // Alice's signature from another record, placed on this one.
  forged.extrinsic = other.extrinsic.slice(0, -encodeCall(payload()).length + 2) + encodeCall(payload()).slice(2)
  assert.match(check(forged).reason, /signature/i)
})
test('a record signed with a metadata hash stays unknown, not forged', () => {
  const out = check(bundleFor(payload(), { mode: 1 }))
  assert.equal(out.status, 'unknown'); assert.match(out.reason, /metadata hash/)
})
test('a transaction extension the checker does not know is refused by name', () => {
  const name = text => Buffer.from(text).toString('hex')
  const bundle = bundleFor(payload())
  // Same length, so the metadata still decodes. This one carries data, so it cannot be ignored.
  const metadata = bundle.metadata.replaceAll(name('CheckMetadataHash'), name('OtherMetadataHash'))
  assert.notEqual(metadata, bundle.metadata)
  assert.match(check({ ...bundle, metadata }).reason, /Unsupported transaction extension OtherMetadataHash/)
})
test('scope comes before the run and the report after it', () => {
  const scope = check(bundleFor(payload(), { number: 2000 }))
  const want = { ...expected, purpose: 'REPORT', digest: 'cd'.repeat(32) }
  const report = check(bundleFor(payload(want), { number: 2100 }), want)
  assert.equal(verifyOrder(scope, report, { startBlock: 2050, endBlock: 2050 }).status, 'match')
  assert.equal(verifyOrder(scope, report, { startBlock: 1999, endBlock: 1999 }).status, 'mismatch')
  assert.equal(verifyOrder(scope, report, { startBlock: 2100, endBlock: 2100 }).status, 'mismatch')
  assert.equal(verifyOrder(scope, report, null).status, 'unknown')
  // One receipt cannot serve as both records.
  assert.equal(verifyOrder(scope, scope, { startBlock: 2050, endBlock: 2050 }).status, 'mismatch')
  assert.equal(verifyOrder(scope, { status: 'unknown' }, { startBlock: 2050, endBlock: 2050 }).status, 'unknown')
})
test('a real finalized Hub remark decodes, with its signature, and is not taken for a Kylix record', () => {
  const account = '0x1c43f8f0ba1c08a55d08d37f7014c6f870c7cda7731c180daa7dcde6a3736443'
  const out = verifyReceipt(real, { genesis: HUB_GENESIS, publishers: [{ account, fromBlock: 0, untilBlock: null }] }, expected)
  assert.equal(out.block.number, 24769626); assert.equal(out.reason, 'Not a KYLIX-SEC-V1 record')
  const changed = { ...real, extrinsic: real.extrinsic.replace('653964', '653965') }
  assert.notEqual(changed.extrinsic, real.extrinsic)
  assert.match(verifyReceipt(changed, { genesis: HUB_GENESIS, publishers: [{ account, fromBlock: 0, untilBlock: null }] }, expected).reason, /signature/i)
})
test('a block replaced during the read is not taken for a final one', async () => {
  let finalized = false
  const rpc = async (method, [arg] = []) => {
    if (method === 'chain_getFinalizedHead') { await null; finalized = true; return '0xfinal' }
    if (method === 'chain_getHeader') return arg === '0xfinal' ? { number: `0x${real.finalizedNumber.toString(16)}` } : real.header
    // Until the other block is final, this node still names ours.
    if (method === 'chain_getBlockHash') return arg === 0 ? real.genesis : arg === parseInt(real.header.number, 16) ? (finalized ? '0xother' : real.blockHash) : real.eraBlockHash
    if (method === 'chain_getBlock') return { block: { extrinsics: Object.assign([], { [real.extrinsicIndex]: real.extrinsic }) } }
    if (method === 'state_getStorage') return real.events
    if (method === 'state_getMetadata') return real.metadata
    return { specVersion: real.specVersion, transactionVersion: real.transactionVersion }
  }
  const bundle = await collect(rpc, { blockHash: real.blockHash, extrinsicIndex: real.extrinsicIndex })
  assert.equal(bundle.canonicalHash, '0xother')
})
