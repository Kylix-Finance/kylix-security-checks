import test from 'node:test'
import assert from 'node:assert/strict'
import { checkFinding } from '../src/finding.mjs'
import { checkPublicText } from '../src/public-text.mjs'

const A = 'a'.repeat(40), B = 'b'.repeat(40), D = 'd'.repeat(64)
const run = (revision, result) => ({ revision, caseDigest: D, inputDigest: D, seed: '7', harnessDigest: D, expected: 'The amount is refused', result, outputDigest: (result === 'failed' ? '1' : '2').repeat(64) })
const base = (over = {}) => ({
  schemaVersion: 1, id: 'KYLIX-2026-001', controls: ['SEC-12'], impact: 'A synthetic example.', severity: 'low', severityReason: 'No funds move.',
  status: 'confirmed', affectedRevision: A, fixedRevision: null, before: run(A, 'failed'), after: null, reviews: [], deployment: null, acceptance: null, disclosedAt: null, ...over
})
const fixed = over => base({ status: 'fixed-awaiting-verification', fixedRevision: B, after: run(B, 'passed'), ...over })
const release = { revision: B, evidenceDigest: '3'.repeat(64), integratedRerunDigest: '4'.repeat(64), receipts: 'not-applicable', verifiedAt: '2026-12-23T00:00:00Z' }

test('a confirmed finding, a fix and an accepted risk keep separate states', () => {
  assert.equal(checkFinding(base()).status, 'confirmed')
  assert.equal(checkFinding(fixed()).status, 'fixed-awaiting-verification')
  const risk = { reason: 'Agreed limit', acceptedAt: '2026-12-23T00:00:00Z', reviewBy: '2027-01-23T00:00:00Z' }
  assert.equal(checkFinding(base({ status: 'accepted-risk', acceptance: risk })).status, 'accepted-risk')
  assert.throws(() => checkFinding(base({ status: 'accepted-risk' })))
})
test('a resolved claim needs release evidence for the fixed revision and a review', () => {
  const verified = { status: 'release-verified', reviews: ['internal'], deployment: release }
  const evidence = new Set(['1', '2', '3', '4'].map(n => n.repeat(64)))
  assert.equal(checkFinding(fixed(verified), evidence).status, 'release-verified')
  assert.throws(() => checkFinding(fixed(verified)), /present/)
  const zero = '0'.repeat(64)
  assert.throws(() => checkFinding(fixed({ ...verified, deployment: { ...release, evidenceDigest: zero, integratedRerunDigest: zero } }), new Set([...evidence, zero])), /present/)
  assert.throws(() => checkFinding(fixed({ ...verified, deployment: null }), evidence))
  assert.throws(() => checkFinding(fixed({ ...verified, deployment: { ...release, revision: A } }), evidence))
  assert.throws(() => checkFinding(fixed({ ...verified, reviews: [] }), evidence))
  assert.throws(() => checkFinding(base(verified), evidence))
})
test('before and after runs must be the same check, and a changed harness is reported', () => {
  for (const key of ['caseDigest', 'inputDigest']) assert.throws(() => checkFinding(fixed({ after: { ...run(B, 'passed'), [key]: 'e'.repeat(64) } })))
  assert.throws(() => checkFinding(fixed({ after: { ...run(B, 'passed'), seed: '8' } })))
  assert.throws(() => checkFinding(fixed({ after: { ...run(B, 'passed'), expected: 'Anything' } })))
  assert.throws(() => checkFinding(fixed({ before: run(A, 'passed') })))
  assert.equal(checkFinding(fixed({ after: { ...run(B, 'passed'), harnessDigest: 'e'.repeat(64) } })).harnessChanged, true)
})
test('private links, tickets, accounts, hosts and credentials cannot leave in prose', () => {
  for (const impact of ['See https://example.org/x', 'see github.com/a/b', 'fixed in private#5', 'Tracked in #12', `sent to 0x${'1'.repeat(40)}`,
    'mail a@example.org', 'host 192.0.2.1', 'in /home/user/x', 'token ghp_abc', '//private.example.invalid/x', 'ask @private_operator', 'Authorization: Bearer example-token', 'password: x', '-----BEGIN PRIVATE KEY-----']) {
    assert.throws(() => checkFinding(base({ impact })), /contains/, impact)
  }
  assert.throws(() => checkFinding({ ...base(), log: 'raw' }), /schema/)
  assert.throws(() => checkPublicText({ 'https://example.org': 1 }), /contains a link/)
  checkPublicText({ a: ['A supply left less than the 0.01 minimum. SEC-12, 40% fall and/or delay.'] })
})
