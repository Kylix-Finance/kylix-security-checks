import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { publish, readIndex } from '../src/archive.mjs'
import { digest } from '../src/canonical.mjs'
import { checkHistory } from '../src/history.mjs'
import { reconcile } from '../src/reconcile.mjs'
import { verifyReceipt } from '../src/receipt.mjs'
import { encodePayload, HUB_GENESIS } from '../src/anchor.mjs'
import { manifestStub, receiptFor } from './helpers.mjs'
import { alice, bob, bundleFor, policy } from './synthetic-block.mjs'

const root = mkdtempSync(join(tmpdir(), 'kylix-reconcile-')); test.after(() => rmSync(root, { recursive: true, force: true }))
let n = 0
const base = { reportId: null, artifact: null, files: [], supersedes: null, reason: null, recordedAt: '2026-12-23T00:00:00Z' }
const add = (d, kind, campaignId, reportId, bytes, over = {}) => {
  const entry = { ...base, kind, campaignId, reportId, artifact: bytes ? digest(bytes) : null, ...over }
  return publish(d, entry, kind === 'report' ? [bytes, 'results'] : bytes ? [bytes] : [], { receipt: receiptFor(entry) })
}
const m1 = manifestStub('C1', 'HUB-R0001'), m2 = manifestStub('C2', 'HUB-R0002')
const archive = () => { const d = join(root, `r${++n}`); add(d, 'scope', 'C1', null, 's1'); add(d, 'report', 'C1', 'HUB-R0001', m1); return d }
const ready = (d, over = {}) => ({
  trustedHead: checkHistory(readIndex(d)).head, catalogDigest: digest('s1'), manifestDigest: digest(m1), order: { status: 'match' }, receipts: { scope: { status: 'match' }, report: { status: 'match' } }, signerAvailable: true,
  drift: { reassess: [], unconfirmed: [] }, findings: { confirmed: 3, published: 1, withheld: 2 }, capReview: { limits: 'L1' }, liveLimits: 'L1', disclosureApproved: true, ...over
})
const run = (d, over) => reconcile(d, 'HUB-R0001', ready(d, over))

test('a fully reconciled report is complete', () => assert.deepEqual(run(archive()), { reportId: 'HUB-R0001', complete: true, pending: [], differences: [] }))
test('an unavailable signer or a missing receipt stays pending with an owner', () => {
  const out = run(archive(), { receipts: { scope: { status: 'match' } }, signerAvailable: false })
  assert.equal(out.complete, false); assert.equal(out.pending[0].owner, 'signer'); assert.match(out.pending[0].action, /available approved signer/)
  assert.match(run(archive(), { receipts: {} }).pending[0].action, /earlier submissions/)
})
test('an interrupted publication, a stale cap review and unreconciled findings are listed', () => {
  const d = archive(); add(d, 'scope', 'C2', null, 's2')
  const out = run(d, { liveLimits: 'L2', findings: { confirmed: 3, published: 1, withheld: 1 }, disclosureApproved: false, drift: null })
  assert.deepEqual(out.pending.map(p => p.item), ['campaign C2', 'current Hub state', 'cap review', 'disclosure'])
  assert.match(out.differences[0], /do not add up/)
})
test('a wrong release head, a replaced or withdrawn report and drift contradict it', () => {
  assert.match(run(archive(), { trustedHead: { sequence: 9, digest: '0'.repeat(64) } }).differences[0], /older than/)
  assert.match(run(archive(), { manifestDigest: digest('other') }).differences[0], /differs from the archived/)
  const newer = archive(); add(newer, 'scope', 'C2', null, 's2'); add(newer, 'report', 'C2', 'HUB-R0002', m2, { supersedes: 'HUB-R0001' })
  assert.match(run(newer).differences[0], /HUB-R0002/)
  const pulled = archive(); add(pulled, 'withdrawal', 'C1', 'HUB-R0001', null, { reason: 'Compromised file' })
  assert.match(run(pulled).differences[0], /Compromised file/)
  assert.match(run(archive(), { drift: { reassess: ['SEC-08'], unconfirmed: [] } }).differences[0], /SEC-08/)
  assert.match(reconcile(archive(), 'HUB-R0009', ready(archive())).differences.at(-1), /not in the archive/)
})
test('the same report cannot be released twice', () => {
  const d = archive(); add(d, 'scope', 'C2', null, 's2')
  assert.throws(() => add(d, 'report', 'C2', 'HUB-R0001', manifestStub('C2', 'HUB-R0001')), /twice/)
})
test('after a publisher change, old records stay valid and the old key stops working', () => {
  const want = { purpose: 'REPORT', campaignId: 'C1', digest: digest('m1') }, payload = encodePayload({ genesis: HUB_GENESIS, ...want })
  const rotated = { ...policy, publishers: [{ account: alice.address, fromBlock: 1000, untilBlock: 2999 }, { account: bob.address, fromBlock: 3000, untilBlock: null }] }
  const status = (signer, number) => verifyReceipt(bundleFor(payload, { signer, number }), rotated, want).status
  assert.deepEqual([status(alice, 2000), status(alice, 3000), status(bob, 2000), status(bob, 3000)], ['match', 'mismatch', 'mismatch', 'match'])
})
test('an open cap review or a wrong record order keeps a report incomplete', () => {
  assert.deepEqual(run(archive(), { capReview: {}, liveLimits: undefined }).pending.map(p => p.item), ['cap review'])
  assert.equal(run(archive(), { capReview: { limits: true }, liveLimits: true }).complete, false)
  assert.match(run(archive(), { order: { status: 'mismatch', reason: 'Published before the run ended' } }).differences[0], /before the run ended/)
  assert.equal(run(archive(), { order: undefined }).pending[0].item, 'order of the Hub records')
})
