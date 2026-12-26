import test from 'node:test'
import assert from 'node:assert/strict'
import { canonical, digest } from '../src/canonical.mjs'
import { bountyStatus, NO_REVIEW, reviewStatus } from '../src/external-review.mjs'

const D = 'd'.repeat(64)
const review = over => ({ schemaVersion: 1, reviewer: 'Example Reviewer', publisherCheck: { method: 'signed-by-reviewer', checkedAt: '2026-12-01T00:00:00Z', evidence: D }, reportUrl: 'https://reviewer.example/report', reportDigest: D,
  controls: ['SEC-08', 'SEC-09'], exclusions: ['The app'], startedAt: '2026-11-01T00:00:00Z', finishedAt: '2026-11-20T00:00:00Z', components: [{ component: 'core', value: 'v1' }], openFindings: 1, retestDigest: null, ...over })
const confirmed = [{ recordDigest: digest(canonical(review())) }]
const live = value => ({ components: { core: { category: 'contract-code', value } } })

test('a confirmed review counts only for its own scope', () => {
  const out = reviewStatus([review()], live('v1'), confirmed)
  assert.match(out.statement, /2 of 24/); assert.deepEqual(out.covered, ['SEC-08', 'SEC-09']); assert.deepEqual(out.reviews[0].exclusions, ['The app']); assert.equal(out.reviews[0].openFindings, 1)
})
test('an unconfirmed reviewer, an older deployment and unknown state never count as current', () => {
  assert.equal(reviewStatus([review({ publisherCheck: null })], live('v1'), confirmed).statement, NO_REVIEW)
  assert.equal(reviewStatus([review()], live('v2'), confirmed).reviews[0].applies, 'older-deployment')
  assert.equal(reviewStatus([review()], live('v2'), confirmed).statement, NO_REVIEW)
  assert.equal(reviewStatus([review()], null, confirmed).statement, NO_REVIEW)
  assert.equal(reviewStatus([], null, []).statement, NO_REVIEW)
  assert.throws(() => reviewStatus([review({ grade: "A+" })], null, []), /schema/)
})
test('a bounty without money or an owner is shown as not open', () => {
  assert.equal(bountyStatus(null).open, false)
  const full = { fundedAmount: '1,000 USDC', triageOwner: 'x', eligibility: 'x', scope: 'x', disclosure: 'x', payout: 'x' }
  assert.deepEqual(bountyStatus({ ...full, fundedAmount: null }).missing, ['fundedAmount'])
  assert.equal(bountyStatus(full).open, true)
})
test('a review record cannot confirm itself', () => {
  assert.throws(() => reviewStatus([review()], live('v1')), /policy/)
  assert.equal(reviewStatus([review({ components: [{ component: 'core', value: 'v2' }] })], live('v2'), confirmed).statement, NO_REVIEW)
  for (const list of [[], [{ recordDigest: 'e'.repeat(64) }]]) assert.equal(reviewStatus([review()], live('v1'), list).statement, NO_REVIEW)
})
