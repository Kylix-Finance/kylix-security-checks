import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { aggregate, assess } from '../src/outcomes.mjs'
import { runCase, replay } from '../src/replay.mjs'
import { canonical, parseStrict } from '../src/canonical.mjs'

const root = new URL('../', import.meta.url)
const asset = (over = {}) => ({
  assetId: 'test-usd', decimals: 0,
  claims: [{ id: 'lenders', amount: '100' }],
  recoveries: [{ id: 'collateral', amount: '93' }],
  costs: [], reserves: [{ id: 'reserve', layer: 'protocol-reserve', amount: '2', allocated: true }], ...over
})

test('100 owed, 93 recoverable, 2 in reserve gives 7 gross and 5 residual', () => {
  const out = assess(asset())
  assert.equal(out.grossShortfall, '7'); assert.equal(out.residualShortfall, '5')
  assert.deepEqual(out.absorbedBy, [{ party: 'protocol-reserve', amount: '2' }, { party: 'lenders', amount: '5' }])
})
test('a larger reserve absorbs everything and never becomes negative loss', () => {
  const out = assess(asset({ reserves: [{ id: 'r', layer: 'protocol-reserve', amount: '50', allocated: true }] }))
  assert.equal(out.residualShortfall, '0'); assert.equal(out.reservesUsed, '7')
})
test('recoveries above claims give zero shortfall', () => {
  assert.equal(assess(asset({ recoveries: [{ id: 'c', amount: '140' }] })).grossShortfall, '0')
})
test('the approved loss order uses the buffer before protocol reserves', () => {
  const out = assess(asset({ reserves: [
    { id: 'p', layer: 'protocol-reserve', amount: '4', allocated: true },
    { id: 'b', layer: 'buffer', amount: '5', allocated: true }] }))
  assert.deepEqual(out.absorbedBy, [{ party: 'buffer', amount: '5' }, { party: 'protocol-reserve', amount: '2' }])
})
test('an unallocated reserve does not reduce the loss', () => {
  assert.equal(assess(asset({ reserves: [{ id: 'r', layer: 'buffer', amount: '7', allocated: false }] })).residualShortfall, '7')
})
test('costs reduce recoveries once', () => {
  assert.equal(assess(asset({ costs: [{ id: 'fee', amount: '3' }] })).grossShortfall, '10')
  const net = assess(asset({ recoveries: [{ id: 'c', amount: '2' }], costs: [{ id: 'fee', amount: '5' }], reserves: [] }))
  assert.equal(net.residualShortfall, '103')
})
test('missing recoveries, claims or costs stay unknown and never become zero', () => {
  for (const over of [{ recoveries: null }, { recoveries: [{ id: 'c', amount: null }] }, { claims: null }, { costs: [{ id: 'x', amount: null }] }]) {
    const out = assess(asset(over))
    assert.equal(out.grossShortfall, null); assert.equal(out.residualShortfall, null); assert.ok(out.unknown.length)
  }
  const reserve = assess(asset({ reserves: null }))
  assert.equal(reserve.grossShortfall, '7'); assert.equal(reserve.residualShortfall, null)
})
test('duplicate claims or recoveries and non-integer amounts are rejected', () => {
  assert.throws(() => assess(asset({ claims: [{ id: 'a', amount: '1' }, { id: 'a', amount: '1' }] })), /duplicate/i)
  assert.throws(() => assess(asset({ recoveries: [{ id: 'a', amount: '1' }, { id: 'a', amount: '1' }] })), /duplicate/i)
  for (const amount of ['1.5', '-1', '01', '1e3', 1, '']) assert.throws(() => assess(asset({ claims: [{ id: 'a', amount }] })))
})
test('mixed decimals convert exactly, losses round up, missing prices keep native results', () => {
  const six = assess(asset({ assetId: 'six', decimals: 6 })), ten = assess(asset({ assetId: 'ten', decimals: 10 }))
  const price = (assetId, value) => ({ assetId, price: value, priceDecimals: 2 })
  const both = aggregate([six, ten], { currency: 'USD', decimals: 6, prices: [price('six', '100'), price('ten', '500')] })
  assert.equal(both.residualShortfall, '6') // 5 at six decimals, plus 0.0025 rounded up
  const gap = aggregate([six, ten], { currency: 'USD', decimals: 6, prices: [price('six', '100')] })
  assert.equal(gap.residualShortfall, null); assert.deepEqual(gap.unknown, ['ten: price'])
  assert.equal(gap.native.find(a => a.assetId === 'ten').residualShortfall, '5')
  assert.throws(() => aggregate([six, six], { currency: 'USD', decimals: 6, prices: [] }), /duplicate/i)
})

const whole = raw => Number(BigInt(raw) / 10n ** 18n)
const load = id => parseStrict(readFileSync(new URL(`cases/hub/${id}.json`, root)))
test('the delay model reproduces every approved fixture outcome', () => {
  // restored, first settlement, funding delay, paid, remaining debt, supplier loss
  const approved = [[0, 21, 58, 113750, 16250, 0], [5, 21, 58, 113750, 16250, 0], [15, 21, 58, 113750, 16250, 0], [30, 30, 53, 113750, 16250, 0], [60, 60, 60, 111112, 0, 18888]]
  const { runs } = runCase(load('HUB-SETTLEMENT-DELAY')).observed
  assert.deepEqual(runs.map(r => [r.serviceRestoredAt, r.firstSettlementAt, r.firstFundingDelayAt, whole(r.paid), whole(r.remainingDebt), whole(r.outcome.residualShortfall)]), approved)
})
test('every case meets its declared expectation and an altered one does not', () => {
  const { attempts } = replay(root)
  const catalog = parseStrict(readFileSync(new URL('catalog/hub.json', root)))
  assert.equal(attempts.length, catalog.cases.filter(c => c.evidenceKind === 'model' && c.reproducibility === 'public').length)
  assert.ok(attempts.length > 0)
  for (const a of attempts) assert.equal(a.result, 'passed', `${a.caseId}: ${a.reason}`)
  const altered = load('HUB-SETTLEMENT-DELAY'); altered.assert.runs[4].outcome.residualShortfall = '0'
  assert.equal(runCase(altered).result, 'failed')
})
test('an inherited property is not an observation, and another runner is refused', () => {
  assert.equal(runCase({ ...load('HUB-SETTLEMENT-DELAY'), assert: { constructor: { name: 'Object' } } }).result, 'failed')
  const other = parseStrict(readFileSync(new URL('catalog/hub.json', root))); other.revisions.runner = '0'.repeat(64)
  const path = join(mkdtempSync(join(tmpdir(), 'kylix-runner-')), 'hub.json'); writeFileSync(path, canonical(other))
  assert.throws(() => replay(root, pathToFileURL(path)), /replay code differs/)
})
test('two replays give the same results digest', () => {
  assert.equal(replay(root).resultsDigest, replay(root).resultsDigest)
})
test('an unsettled uncovered loan has an unknown recovery', () => {
  const file = load('HUB-SETTLEMENT-DELAY'); file.input.untilMinute = 60
  const last = runCase(file).observed.runs[4]
  assert.equal(last.outcome.residualShortfall, null)
  file.input.serviceRestoredAt = [99]
  assert.equal(runCase({ ...file, assert: { runs: [{ paid: '0' }] } }).observed.runs[0].outcome.residualShortfall, null)
})
test('rounding never makes a keeper pay more than the debt', () => {
  const file = load('HUB-SETTLEMENT-DELAY')
  Object.assign(file.input, { decimals: 0, loans: 1, collateralPerLoan: '8', debtPerLoan: '9', supplied: '9', settlementUnit: '10', price: { start: '1', end: '1', scale: '1', minutes: 1 }, keepers: [{ fromMinute: 0, amount: '50' }], serviceRestoredAt: [0], untilMinute: 1 })
  const [run] = runCase({ ...file, assert: { runs: [{ paid: '9' }] } }).observed.runs
  assert.equal(run.paid, '9'); assert.equal(run.outcome.residualShortfall, '0')
})
test('lender value follows the remaining loss, not the original deposit', () => {
  const file = load('HUB-SAME-ASSET-DEPEG'); file.input.collateral = '10000'
  const [run] = runCase(file).observed.runs
  assert.equal(run.outcome.residualShortfall, '20000'); assert.equal(run.lenderValue, '480000')
})
test('missing timestamps and empty expectations are refused', () => {
  const file = load('HUB-PRICE-AGREEMENT'); delete file.input.steps[0].feeds[0].timestamp
  assert.throws(() => runCase(file), /whole numbers/)
  for (const empty of [{}, { runs: [] }, undefined]) assert.throws(() => runCase({ ...load('HUB-SETTLEMENT-DELAY'), assert: empty }), /assert/)
})
