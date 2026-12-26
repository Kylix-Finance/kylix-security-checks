import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { attemptsDigest, buildCatalog, validateCoverage } from '../src/catalog.mjs'
import { canonical, digest, parseStrict } from '../src/canonical.mjs'
import { reportFor } from './helpers.mjs'

const bytes = readFileSync(new URL('../catalog/hub.json', import.meta.url))
const catalog = parseStrict(bytes)
const fresh = () => structuredClone(catalog)
const firstCase = catalog.cases[0].id

test('24 distinct controls are registered and stay pending until every required kind of evidence exists', () => {
  const out = validateCoverage(catalog, reportFor(catalog))
  assert.equal(out.counts.controls, 24)
  assert.equal(new Set(out.controls.map(c => c.id)).size, 24)
  assert.equal(out.controls.filter(c => c.state === 'passed').length, 0)
  // One case covering several controls never raises the number of controls.
  assert.ok(catalog.cases.some(c => c.controls.length > 1))
})
test('a missing or repeated control is rejected', () => {
  const missing = fresh(); missing.controls = missing.controls.filter(c => c.id !== 'SEC-20')
  assert.throws(() => validateCoverage(missing, reportFor(missing)), /24|SEC-20/)
  const twice = fresh(); twice.controls[1] = structuredClone(twice.controls[0])
  assert.throws(() => validateCoverage(twice, reportFor(twice)), /duplicate/i)
})
test('a dropped, extra or altered case is rejected', () => {
  const dropped = reportFor(catalog); dropped.attempts.shift()
  dropped.attempts.forEach((a, i) => { a.attemptId = `A-${String(i + 1).padStart(4, '0')}` })
  assert.throws(() => validateCoverage(catalog, dropped), new RegExp(firstCase))
  const extra = reportFor(catalog); extra.attempts.push({ ...extra.attempts[0], attemptId: `A-${String(extra.attempts.length + 1).padStart(4, '0')}`, caseId: 'HUB-UNKNOWN' })
  assert.throws(() => validateCoverage(catalog, extra), /HUB-UNKNOWN/)
  const reworded = reportFor(catalog); reworded.attempts[0].expected = 'something easier'
  assert.throws(() => validateCoverage(catalog, reworded), /expected/i)
})
test('changing the catalog after commitment breaks the digest binding', () => {
  const report = reportFor(catalog)
  const moved = fresh(); moved.cases[0].expected = 'something easier'
  report.attempts[0].expected = 'something easier'
  assert.throws(() => validateCoverage(moved, report), /digest/i)
})
test('unknown states and unknown fields are rejected', () => {
  const odd = reportFor(catalog); odd.attempts[0].result = 'mostly-passed'
  assert.throws(() => validateCoverage(catalog, odd), /schema/i)
  const loose = reportFor(catalog); loose.attempts[0].note = 'free text'
  assert.throws(() => validateCoverage(catalog, loose), /schema/i)
})
test('a skipped case needs a reason, survives, and prevents full coverage', () => {
  const report = reportFor(catalog); Object.assign(report.attempts[0], { result: 'skipped', observed: null, reason: 'Not supported yet' })
  const out = validateCoverage(catalog, report)
  assert.equal(out.counts.cases.skipped, 1)
  const control = catalog.cases[0].controls[0]
  assert.equal(out.controls.find(c => c.id === control).state, 'partial')
  report.attempts[0].reason = null
  assert.throws(() => validateCoverage(catalog, report), /reason/i)
})
test('an attempt cannot vanish and a failure cannot be retried away', () => {
  const report = reportFor(catalog)
  const failed = { ...report.attempts[0], result: 'failed', reason: 'Observed another outcome' }
  const retry = { ...report.attempts[0], attemptId: `A-${String(report.attempts.length + 1).padStart(4, '0')}`, retryOf: failed.attemptId }
  report.attempts[0] = failed; report.attempts.push(retry)
  const out = validateCoverage(catalog, report)
  assert.equal(out.cases.find(c => c.id === failed.caseId).state, 'failed')
  assert.equal(out.counts.attempts, report.attempts.length)
  const hidden = structuredClone(report); hidden.attempts.shift()
  assert.throws(() => validateCoverage(catalog, hidden), /attempt/i)
  const unlinked = structuredClone(report); unlinked.attempts.at(-1).retryOf = null
  assert.throws(() => validateCoverage(catalog, unlinked), /retries/i)
})
test('an inconclusive harness run may be retried and stays visible', () => {
  const report = reportFor(catalog)
  const broken = { ...report.attempts[0], result: 'inconclusive', reason: 'Runner crashed' }
  const retry = { ...report.attempts[0], attemptId: `A-${String(report.attempts.length + 1).padStart(4, '0')}`, retryOf: broken.attemptId }
  report.attempts[0] = broken; report.attempts.push(retry)
  const out = validateCoverage(catalog, report)
  assert.equal(out.cases.find(c => c.id === broken.caseId).state, 'passed')
  assert.equal(out.cases.find(c => c.id === broken.caseId).attempts, 2)
})
test('a withheld required case prevents full public coverage', () => {
  const report = reportFor(catalog); report.attempts[0].disclosure = 'withheld'
  const out = validateCoverage(catalog, report)
  assert.equal(out.publicCoverage, 'partial')
})
test('a dependency on a missing or circular case is rejected', () => {
  const missing = fresh(); missing.cases[0].dependsOn = ['HUB-NOPE']
  assert.throws(() => validateCoverage(missing, reportFor(missing)), /HUB-NOPE/)
  const loop = fresh(); loop.cases[0].dependsOn = [loop.cases[1].id]; loop.cases[1].dependsOn = [loop.cases[0].id]
  assert.throws(() => validateCoverage(loop, reportFor(loop)), /circular/i)
})
test('two builds and shuffled sources give the same bytes as the committed catalog', () => {
  const source = parseStrict(readFileSync(new URL('../catalog/source.json', import.meta.url)))
  const root = new URL('../', import.meta.url)
  const one = canonical(buildCatalog(source, root))
  const shuffled = structuredClone(source); shuffled.controls.reverse(); shuffled.cases.reverse()
  assert.equal(canonical(buildCatalog(shuffled, root)), one)
  assert.equal(bytes.toString(), one)
  assert.equal(digest(one), digest(bytes))
})
test('a removed final attempt and a re-signed smaller scope are caught by the trusted checkpoint', () => {
  const report = reportFor(catalog)
  report.attempts.push({ ...report.attempts[0], attemptId: `A-${String(report.attempts.length + 1).padStart(4, '0')}`, retryOf: report.attempts[0].attemptId, result: 'failed', reason: 'Observed another outcome' })
  const trusted = { catalogDigest: digest(bytes), attempts: report.attempts.length, attemptsDigest: attemptsDigest(report) }
  assert.equal(validateCoverage(catalog, report, trusted).completeness, 'match')
  const cut = structuredClone(report); cut.attempts.pop()
  assert.equal(validateCoverage(catalog, cut).completeness, 'unknown')
  assert.equal(validateCoverage(catalog, cut).publicCoverage, 'partial')
  assert.throws(() => validateCoverage(catalog, cut, trusted), /attempt log/)
  const smaller = fresh(); smaller.cases = smaller.cases.filter(c => c.id !== 'HUB-UNKNOWN-RECOVERY')
  const resigned = reportFor(smaller)
  validateCoverage(smaller, resigned)
  assert.throws(() => validateCoverage(smaller, resigned, { ...trusted, attempts: resigned.attempts.length, attemptsDigest: attemptsDigest(resigned) }), /before the run/)
})
test('a control cannot rest on models alone, and private text is refused anywhere in a report', () => {
  const weak = fresh(); weak.controls[0].requiredEvidence = ['model']
  assert.throws(() => validateCoverage(weak, reportFor(weak)), /models alone/)
  const leak = reportFor(catalog); leak.attempts[0].command = 'curl https://private.example.invalid/review'
  assert.throws(() => validateCoverage(catalog, leak), /contains a link/)
})
test('a failed prerequisite reaches every case that depends on it, in any order', () => {
  const chain = fresh(); const [a, b, c] = chain.cases
  chain.cases.forEach(x => { x.dependsOn = [] }); a.dependsOn = [b.id]; b.dependsOn = [c.id]
  const report = reportFor(chain); Object.assign(report.attempts[2], { result: 'failed', reason: 'Observed another outcome' })
  assert.deepEqual(validateCoverage(chain, report).cases.slice(0, 3).map(x => x.state), ['inconclusive', 'inconclusive', 'failed'])
})
test('a model cannot be relabelled as live evidence, and every pass needs files', () => {
  const relabelled = fresh(); relabelled.cases[0].evidenceKind = 'finalized-hub-observation'
  assert.throws(() => validateCoverage(relabelled, reportFor(relabelled)), /wrong evidence kind/)
  const live = fresh(); Object.assign(live.cases[0], { evidenceKind: 'finalized-hub-observation', fixture: { ...live.cases[0].fixture, path: 'evidence/block.json' } })
  for (const c of [live, fresh()]) {
    const bare = reportFor(c); bare.attempts[0].files = []
    assert.throws(() => validateCoverage(c, bare), /needs evidence files/)
  }
})
test('a case only the team can repeat does not count toward full public coverage', () => {
  const report = c => { const r = reportFor(c); return [c, r, { catalogDigest: r.catalogDigest, attempts: r.attempts.length, attemptsDigest: attemptsDigest(r) }] }
  const c = fresh(); c.cases[0].reproducibility = 'restricted'
  const out = validateCoverage(...report(c))
  assert.equal(out.controls.find(x => x.id === c.cases[0].controls[0]).withheld, true)
})
test('live evidence earns nothing until a check for its kind has passed', () => {
  const c = fresh(); Object.assign(c.cases[0], { evidenceKind: 'finalized-hub-observation', dependsOn: [], fixture: { ...c.cases[0].fixture, path: 'evidence/copied-model.json' } })
  const r = reportFor(c); r.attempts[0].files = [{ path: 'evidence/copied-model.json', size: 1, sha256: c.cases[0].fixture.sha256 }]
  const trusted = { catalogDigest: r.catalogDigest, attempts: r.attempts.length, attemptsDigest: attemptsDigest(r), verified: [] }
  const id = c.controls.find(x => c.cases[0].controls.includes(x.id) && x.requiredEvidence.includes('finalized-hub-observation'))?.id
  assert.ok(id)
  const missing = t => validateCoverage(c, r, t).controls.find(x => x.id === id).missingEvidence.includes('finalized-hub-observation')
  const after = structuredClone(c); after.cases[1].dependsOn = [after.cases[0].id]
  const ar = reportFor(after); ar.attempts[0].files = r.attempts[0].files
  const at = v => validateCoverage(after, ar, { catalogDigest: ar.catalogDigest, attempts: ar.attempts.length, attemptsDigest: attemptsDigest(ar), verified: v }).cases[1].state
  assert.deepEqual([at([]), at(['A-0001'])], ['inconclusive', 'passed'])
  assert.deepEqual([missing(null), missing(trusted), missing({ ...trusted, verified: ['A-0001'] })], [true, true, false])
})
