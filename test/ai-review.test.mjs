import test from 'node:test'
import assert from 'node:assert/strict'
import { canonical, digest } from '../src/canonical.mjs'
import { aiReviews } from '../src/ai-review.mjs'

const P = 'a'.repeat(64), R = 'b'.repeat(40)
const review = over => ({ schemaVersion: 1, family: 'Example model', version: 'example-1', scope: 'verifier', policyDigest: P, revision: R, reviewedAt: '2026-12-23T00:00:00Z', runId: 'run-1', disposition: 'accepted', unconfirmed: 0, provider: null, ...over })
const run = (records, over) => aiReviews(records, { revision: R, policyDigest: P, required: ['verifier'], ...over })

test('AI use is reported by the team until someone checked the provider receipt', () => {
  assert.equal(run([review()]).reviews[0].evidence, 'team-reported')
  assert.equal(run([review({ provider: P })]).reviews[0].evidence, 'team-reported')
  const checked = review({ provider: P }), verified = [digest(canonical(checked))]
  assert.equal(run([checked], { verified }).reviews[0].evidence, 'provider-verified')
  for (const over of [{ version: 'other' }, { provider: 'c'.repeat(64) }]) assert.equal(run([{ ...checked, ...over }], { verified }).reviews[0].evidence, 'team-reported')
  assert.equal(run([review()], { verified: [digest(canonical(review()))] }).reviews[0].evidence, 'team-reported')
  assert.equal(run([review({ version: null })]).reviews[0].version, 'not reported')
})
test('a required review needs its own accepted run for this revision and policy', () => {
  assert.deepEqual(run([review()]).missing, [])
  for (const over of [{ revision: 'c'.repeat(40) }, { policyDigest: 'c'.repeat(64) }, { scope: 'website' }, { disposition: 'inconclusive' }]) assert.deepEqual(run([review(over)]).missing, ['verifier'])
  assert.deepEqual(run([review()], { required: ['verifier', 'economics'] }).missing, ['economics'])
  assert.deepEqual(run([review(), review({ runId: 'run-2', disposition: 'changes-requested' })]).missing, ['verifier'])
})
test('the latest date decides, not the order of the list', () => {
  const refused = review({ runId: 'run-2', disposition: 'changes-requested', reviewedAt: '2026-12-24T00:00:00Z' })
  for (const list of [[review(), refused], [refused, review()]]) assert.deepEqual(run(list).missing, ['verifier'])
  assert.deepEqual(run([review({ reviewedAt: '2026-12-25T00:00:00Z' }), refused]).missing, [])
})
test('unconfirmed suggestions stay apart, and repeated runs or private text are refused', () => {
  assert.equal(run([review({ unconfirmed: 3 })]).unconfirmed, 3)
  assert.throws(() => run([review(), review()]), /twice/)
  assert.throws(() => run([review({ scope: 'see https://private.example.invalid/x' })]), /link/)
  assert.throws(() => run([review({ confirmed: 2 })]), /schema/)
})
