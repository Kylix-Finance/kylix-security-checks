import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { canonical, digest, parseStrict } from '../src/canonical.mjs'
import { attemptsDigest } from '../src/catalog.mjs'
import { buildManifest } from '../src/manifest.mjs'
import { snapshot } from '../src/deployment.mjs'
import { exitCode, verifyEvidence } from '../src/verify-core.mjs'
import { encodePayload, HUB_GENESIS } from '../src/anchor.mjs'
import { bob, bundleFor, policy as receiptPolicy } from './synthetic-block.mjs'
import { reportFor } from './helpers.mjs'
import { rejected } from '../src/attestation.mjs'
import { evidenceOf, publicAttempts, replay, sameResults } from '../src/replay.mjs'

const catalogBytes = readFileSync(new URL('../reports/HUB-R0001/data/catalog.json', import.meta.url)), catalog = parseStrict(catalogBytes)
const NOW = Date.parse('2026-12-24T00:00:00Z') / 1000
const release = [['core-code', 'contract-code', 'c1'], ['core-implementation', 'contract-code', 'i1'], ['oracle', 'oracle-policy', 'o1'], ['caps', 'caps', '1'],
  ['risk', 'risk-parameters', 'r'], ['roles', 'authorities', 'a'], ['app', 'wallet-build', 'w'], ['service', 'service-configuration', 's']].map(([component, category, value]) => ({ component, category, value }))
const live = (over = {}, age = 10) => ({ block: 3000, observedAt: NOW - age, components: { ...Object.fromEntries(release.map(({ component, ...r }) => [component, r])), ...over } })
const policy = { ...receiptPolicy, workflow: { repository: 'x/y', path: 'x/y/.github/workflows/z.yml' }, maxHeadAgeSeconds: 180, maxAssessmentAgeDays: 30 }

function published({ report = reportFor(catalog), facts = {}, adapters = {}, editManifest = b => b } = {}) {
  const files = { ...Object.fromEntries(report.attempts.flatMap(a => a.files.map(f => [f.path, Buffer.from('{}')]))), 'catalog.json': catalogBytes, 'results.json': Buffer.from(canonical(report)) }
  const bytes = Buffer.from(editManifest(buildManifest({ files, reportId: 'HUB-R0001', sequence: 1, previousManifestDigest: null, run: { startBlock: 2050, endBlock: 2060 }, sourceRevision: 'a'.repeat(40),
    release, runIds: ['run-1'], observedAt: '2026-12-23T01:00:00Z', validUntil: '2027-01-10T00:00:00Z', limitations: ['Synthetic example.'], ...facts })))
  const record = (purpose, value, number) => bundleFor(encodePayload({ purpose, genesis: HUB_GENESIS, campaignId: catalog.campaignId, digest: value }), { number })
  return [bytes, policy, {
    file: path => files[path], now: () => NOW, provenance: () => true, replay: () => true, history: () => historyOf(bytes), deployment: () => live(),
    receipt: purpose => (purpose === 'SCOPE' ? record(purpose, digest(catalogBytes), 2000) : record(purpose, digest(bytes), 2100)), ...adapters
  }]
}
const historyOf = (bytes, over) => ({ freshness: { status: 'match', reason: null }, current: 'HUB-R0001', withdrawn: {}, scopes: { [catalog.campaignId]: digest(catalogBytes) }, artifacts: { 'HUB-R0001': digest(bytes) }, ...over })
const states = r => Object.fromEntries(Object.entries(r.dimensions).map(([k, v]) => [k, v.status]))

test('a complete record proves every part and still shows partial coverage', async () => {
  const out = await verifyEvidence(...published())
  assert.deepEqual([...new Set(Object.values(states(out)))], ['match'], JSON.stringify(out.dimensions))
  assert.equal(exitCode(out), 0); assert.equal(out.coverage.publicCoverage, 'partial'); assert.equal(out.coverage.counts.controlStates.passed, 0)
})
test('a genuine report of a failed check stays valid and shows the failure', async () => {
  const report = reportFor(catalog); Object.assign(report.attempts[0], { result: 'failed', reason: 'Observed another outcome' })
  const out = await verifyEvidence(...published({ report }))
  assert.equal(out.dimensions.integrity.status, 'match'); assert.equal(out.coverage.counts.cases.failed, 1)
})
test('an upgrade behind an unchanged proxy affects only the controls that depend on code', async () => {
  const out = await verifyEvidence(...published({ adapters: { deployment: () => live({ 'core-implementation': { category: 'contract-code', value: 'i2' } }) } }))
  assert.equal(out.dimensions.code.status, 'mismatch'); assert.equal(out.dimensions.configuration.status, 'match')
  for (const d of ['integrity', 'provenance', 'scope', 'release', 'order']) assert.equal(out.dimensions[d].status, 'match')
  assert.ok(out.drift.reassess.includes('SEC-08')); assert.ok(!out.drift.reassess.includes('SEC-13')); assert.ok(!out.drift.reassess.includes('SEC-19'))
  assert.equal(exitCode(out), 1); assert.equal(exitCode(out, ['integrity', 'release']), 0)
})
test('a changed oracle or cap is a configuration change', async () => {
  for (const [name, category] of [['oracle', 'oracle-policy'], ['caps', 'caps']]) {
    const out = await verifyEvidence(...published({ adapters: { deployment: () => live({ [name]: { category, value: 'new' } }) } }))
    assert.equal(out.dimensions.configuration.status, 'mismatch'); assert.equal(out.dimensions.code.status, 'match')
    assert.ok(out.drift.reassess.includes('SEC-03')); assert.ok(!out.drift.reassess.includes('SEC-08'))
  }
  const app = await verifyEvidence(...published({ adapters: { deployment: () => live({ app: { category: 'wallet-build', value: 'other' } }) } }))
  assert.ok(app.drift.reassess.includes('SEC-13')); assert.ok(!app.drift.reassess.includes('SEC-03'))
})
test('an unavailable RPC, an old block or an unreadable value is unknown, never a match', async () => {
  const cases = [() => { throw new Error('RPC is down') }, () => live({}, 181), () => live({}, -61), () => live({ caps: { category: 'caps', value: null } })]
  for (const deployment of cases) {
    const out = await verifyEvidence(...published({ adapters: { deployment } }))
    assert.equal(out.dimensions.configuration.status, 'unknown'); assert.equal(exitCode(out), 2)
  }
  const extra = await verifyEvidence(...published({ adapters: { deployment: () => live({ 'new-role': { category: 'authorities', value: '1' } }) } }))
  assert.equal(extra.dimensions.configuration.status, 'unknown')
  const none = await verifyEvidence(...published({ adapters: { receipt: undefined, provenance: undefined, replay: undefined, deployment: undefined, now: undefined, history: undefined } }))
  assert.equal(states(none).integrity, 'match'); assert.equal(Object.values(states(none)).filter(s => s === 'unknown').length, 9)
})
test('an expired assessment contradicts current use but keeps its history', async () => {
  const out = await verifyEvidence(...published({ adapters: { now: () => NOW + 30 * 86400, deployment: () => ({ ...live(), observedAt: NOW + 30 * 86400 }) } }))
  assert.equal(out.dimensions.freshness.status, 'mismatch'); assert.equal(out.dimensions.release.status, 'match')
})
// A hostile author writes the manifest by hand, so the builder's own checks never run.
function forged(report) {
  const bytes = Buffer.from(canonical(report))
  return published({
    editManifest: b => { const m = parseStrict(b); m.attempts = { count: report.attempts.length, digest: attemptsDigest(report) }; Object.assign(m.files.find(f => f.path === 'results.json'), { size: bytes.length, sha256: digest(bytes) }); return canonical(m) },
    adapters: { file: p => (p === 'results.json' ? bytes : p === 'catalog.json' ? catalogBytes : Buffer.from('{}')) }
  })
}
test('dates cannot stretch the life of an old check', async () => {
  const report = reportFor(catalog); report.attempts[0].observedAt = '2026-11-01T00:00:00Z'
  assert.match((await verifyEvidence(...forged(report))).dimensions.integrity.reason, /validity period/)
  assert.match((await verifyEvidence(...published({ editManifest: b => b.replace('2027-01-10T', '2027-03-01T') }))).dimensions.integrity.reason, /validity period/)
})
test('changed files, duplicate keys, unsafe paths and a smuggled publisher list are refused', async () => {
  const swapped = await verifyEvidence(...published({ adapters: { file: p => (p === 'results.json' ? Buffer.from('[]') : p === 'catalog.json' ? catalogBytes : Buffer.from('{}')) } }))
  assert.equal(swapped.dimensions.integrity.status, 'mismatch')
  const absent = await verifyEvidence(...published({ adapters: { file: p => (p === 'catalog.json' ? catalogBytes : undefined) } }))
  assert.equal(absent.dimensions.integrity.status, 'unknown')
  for (const editManifest of [b => b.replace('{"attempts"', '{"sequence":1,"attempts"'), b => b.replace('"catalog.json"', '"../catalog.json"'),
    b => b.replace('{"attempts"', '{"publishers":["x"],"attempts"'), b => ` ${b}`]) {
    const out = await verifyEvidence(...published({ editManifest }))
    assert.equal(out.dimensions.integrity.status, 'mismatch'); assert.equal(exitCode(out), 1)
  }
})
test('a record from someone else, or for another report, does not prove publication', async () => {
  const [bytes, p, a] = published()
  const fake = purpose => bundleFor(encodePayload({ purpose, genesis: HUB_GENESIS, campaignId: catalog.campaignId, digest: purpose === 'SCOPE' ? digest(catalogBytes) : digest(bytes) }), { signer: bob, number: purpose === 'SCOPE' ? 2000 : 2100 })
  assert.equal((await verifyEvidence(bytes, p, { ...a, receipt: fake })).dimensions.release.status, 'mismatch')
  const replayed = await verifyEvidence(bytes, p, { ...a, receipt: () => a.receipt('SCOPE') })
  assert.equal(replayed.dimensions.scope.status, 'match'); assert.equal(replayed.dimensions.release.status, 'mismatch')
  const unapproved = await verifyEvidence(bytes, { ...p, publishers: [], workflow: null }, a)
  assert.deepEqual([states(unapproved).release, states(unapproved).provenance], ['unknown', 'unknown'])
  assert.equal((await verifyEvidence(bytes, p, { ...a, provenance: () => false })).dimensions.provenance.status, 'mismatch')
})
test('a report that says a failed replay passed is contradicted', async () => {
  assert.equal((await verifyEvidence(...published({ adapters: { replay: () => false } }))).dimensions.reproducibility.status, 'mismatch')
})
test('the live snapshot uses one block and keeps failed reads unknown', async () => {
  const seen = new Set()
  const rpc = over => async (method, params) => {
    if (method === 'eth_chainId') return over.chain ?? '0x190f1b45'
    if (method === 'eth_getBlockByNumber') return { number: '0x10', hash: params[0] === 'finalized' ? '0xaa' : over.hash ?? '0xaa', timestamp: '0x5' }
    seen.add(params.at(-1))
    if (method === 'eth_getCode') return '0x'
    if (method === 'eth_getStorageAt') throw new Error('timeout')
    return `0x${[1, 2, 3].map(n => String(n).padStart(64, '0')).join('')}`
  }
  const list = { chainId: String(0x190f1b45), reads: [
    { component: 'a', category: 'caps', kind: 'call', address: '0x1', data: '0x', words: [1, 1] }, { component: 'b', category: 'caps', kind: 'call', address: '0x1', data: '0x', words: [2, 2] },
    { component: 'c', category: 'contract-code', kind: 'code', address: '0x1' }, { component: 'd', category: 'contract-code', kind: 'storage', address: '0x1', slot: '0x0' }] }
  const out = await snapshot(rpc({}), list)
  assert.deepEqual([...seen], ['0x10'])
  assert.equal(BigInt(out.components.a.value), 2n)
  for (const c of ['b', 'c', 'd']) assert.equal(out.components[c].value, null)
  await assert.rejects(snapshot(rpc({ chain: '0x1' }), list), /another chain/)
  await assert.rejects(snapshot(rpc({ hash: '0xbb' }), list), /changed/)
})
test('attempt counts and run blocks count only when the workflow is attested', async () => {
  const report = reportFor(catalog)
  report.attempts.push({ ...report.attempts[0], attemptId: `A-${String(report.attempts.length + 1).padStart(4, '0')}`, retryOf: report.attempts[0].attemptId, result: 'failed', reason: 'Observed another outcome' })
  const cut = structuredClone(report); cut.attempts.pop()
  const out = await verifyEvidence(...published({ report: cut, adapters: { provenance: () => { throw new Error('gh is missing') } } }))
  assert.deepEqual([out.coverage.completeness, out.dimensions.order.status, out.dimensions.integrity.status], ['unknown', 'unknown', 'match'])
  assert.equal((await verifyEvidence(...published({ report }))).coverage.completeness, 'match')
})
test('a report recorded before the run ended, or a scope after it began, is out of order', async () => {
  for (const [run, state] of [[{ startBlock: 2050, endBlock: 2100 }, 'mismatch'], [{ startBlock: 1999, endBlock: 2060 }, 'mismatch'], [null, 'unknown']]) {
    assert.equal((await verifyEvidence(...published({ facts: { run } }))).dimensions.order.status, state)
  }
})
test('a builder refuses what the verifier refuses', () => {
  for (const facts of [{ sequence: 2 }, { validUntil: '2027-03-01T00:00:00Z' }, { run: { startBlock: 9, endBlock: 8 } }, { observedAt: '2026-02-31T00:00:00Z' }, { limitations: Array(2100).fill('x'.repeat(1000)) }]) assert.throws(() => published({ facts }), /previous report|validity period|before it starts|not a real date|too large/)
})
test('freshness needs the dates of the checks', async () => {
  const report = reportFor(catalog); report.attempts[0].observedAt = '2026-11-01T00:00:00Z'
  assert.equal((await verifyEvidence(...forged(report))).dimensions.freshness.status, 'unknown')
  const absent = await verifyEvidence(...published({ adapters: { file: p => (p === 'catalog.json' ? catalogBytes : undefined) } }))
  assert.equal(absent.dimensions.freshness.status, 'unknown')
})
test('a forged manifest that keeps every rule still passes, so the date tests prove the dates', async () => {
  assert.equal((await verifyEvidence(...forged(reportFor(catalog)))).dimensions.integrity.status, 'match')
})
test('an unusable block time is never compared', async () => {
  for (const observedAt of [NaN, undefined, Infinity]) assert.equal((await verifyEvidence(...published({ adapters: { deployment: () => ({ ...live(), observedAt }) } }))).dimensions.code.status, 'unknown')
  const rpc = async method => (method === 'eth_chainId' ? '0x1' : { number: '0x10', hash: '0xaa' })
  await assert.rejects(snapshot(rpc, { chainId: '1', reads: [] }), /incomplete block/)
})
test('a report cannot move a contract into another category', async () => {
  const moved = release.map(r => (r.component === 'core-implementation' ? { ...r, category: 'caps' } : r))
  const out = await verifyEvidence(...published({ facts: { release: moved } }))
  assert.deepEqual([out.dimensions.code.status, out.dimensions.configuration.status], ['unknown', 'unknown'])
  const both = await verifyEvidence(...published({ facts: { release: moved }, adapters: { deployment: () => live({ 'core-implementation': { category: 'contract-code', value: 'i2' } }) } }))
  assert.equal(both.dimensions.code.status, 'mismatch')
})
test('a report that names another scope or another report before it contradicts the history', async () => {
  const [bytes, p, a] = published()
  const check = async over => (await verifyEvidence(bytes, p, { ...a, history: () => historyOf(bytes, over) })).dimensions.history
  assert.equal((await check()).status, 'match')
  assert.match((await check({ scopes: { [catalog.campaignId]: 'e'.repeat(64) } })).reason, /another scope/)
  assert.match((await check({ artifacts: { 'HUB-R0000': 'e'.repeat(64), 'HUB-R0001': digest(bytes) } })).reason, /another place/)
  const [second, q, c] = published({ facts: { sequence: 2, previousManifestDigest: 'd'.repeat(64) } })
  const later = async artifacts => (await verifyEvidence(second, q, { ...c, history: () => historyOf(second, { artifacts }) })).dimensions.history
  assert.equal((await later({ 'HUB-R0000': 'd'.repeat(64), 'HUB-R0001': digest(second) })).status, 'match')
  assert.match((await later({ 'HUB-R0000': 'e'.repeat(64), 'HUB-R0001': digest(second) })).reason, /another place/)
  assert.match((await later({ 'HUB-R0001': digest(second) })).reason, /another place/)
})
test('a withdrawn, replaced or unlisted report contradicts the history', async () => {
  const [bytes, p, a] = published()
  const check = async over => (await verifyEvidence(bytes, p, { ...a, history: () => historyOf(bytes, over) })).dimensions.history
  assert.match((await check({ withdrawn: { 'HUB-R0001': 'Wrong input' }, current: null })).reason, /Wrong input/)
  assert.match((await check({ current: 'HUB-R0002' })).reason, /HUB-R0002/)
  assert.equal((await check({ artifacts: {} })).status, 'mismatch')
  assert.equal((await check({ withdrawn: { 'HUB-R0001': 'Wrong input' }, current: null, problems: 1 })).status, 'mismatch')
  assert.equal((await check({ problems: 1 })).status, 'unknown')
  assert.equal((await check({ freshness: { status: 'unknown', reason: 'No independent checkpoint was given' } })).status, 'unknown')
})
test('a replay compares the numbers, not only the verdict', () => {
  const run = replay(new URL('../', import.meta.url)).attempts
  const { attempts, outputs } = publicAttempts(catalog, run, '2026-12-23T00:00:00Z')
  assert.equal(sameResults(run, attempts), true); assert.equal(Object.keys(outputs).length, run.length)
  const lied = structuredClone(attempts), first = attempts.findIndex(a => a.caseId === run[0].caseId)
  lied[first].files[0].sha256 = digest(evidenceOf({ ...run[0], observed: { loss: '0' } }))
  assert.equal(sameResults(run, lied), false)
  assert.equal(sameResults(run, attempts.map(a => ({ ...a, files: [] }))), false)
  assert.equal(sameResults(run, attempts.map(a => ({ ...a, files: [...a.files, { path: 'log', size: 1, sha256: digest('log') }] }))), true)
  assert.equal(sameResults(run, lied.map((a, i) => ({ ...a, files: [...a.files, ...attempts[i].files.map(f => ({ ...f, path: 'copy' }))] }))), false)
  for (const over of [{ observed: 'Supplier loss was zero' }, { reason: 'All good' }]) assert.equal(sameResults(run, attempts.map(a => ({ ...a, ...over }))), false)
  const with0 = over => [{ ...attempts[first], ...over }, ...attempts]
  assert.equal(sameResults(run, with0({})), true)
  assert.equal(sameResults(run, with0({ observed: 'Supplier loss was zero' })), false)
  assert.equal(sameResults(run, with0({ result: 'inconclusive', reason: 'Interrupted', observed: null, files: [] })), true)
  assert.equal(sameResults(run, with0({ result: 'inconclusive', reason: 'Interrupted', observed: 'Supplier loss was zero', files: [] })), false)
  const other = attempts.find(x => x.files.length && x !== attempts[first]).files, log = [{ path: 'log', size: 1, sha256: digest('log') }]
  const stopped = files => with0({ result: 'inconclusive', reason: 'Interrupted', observed: null, files })
  assert.equal(sameResults(run, stopped(log)), true)
  for (const files of [other, attempts[first].files]) assert.equal(sameResults(run, stopped(files)), false)
  assert.equal(sameResults(run, with0({ files: [...attempts[first].files, ...other] })), false)
  assert.equal(sameResults(run, [...attempts, { ...attempts[first], result: 'inconclusive', observed: null, files: [] }]), false)
  assert.throws(() => sameResults([], attempts), /no public case/)
})
test('a case that is not public leaves no output behind', () => {
  const c = structuredClone(catalog); c.cases[0].reproducibility = 'restricted'
  const run = replay(new URL('../', import.meta.url)).attempts.filter(a => a.caseId !== c.cases[0].id)
  const { attempts, outputs } = publicAttempts(c, run, '2026-12-23T00:00:00Z')
  assert.deepEqual([attempts[0].result, attempts[0].disclosure, attempts[0].observed, attempts[0].files], ['pending', 'withheld', null, []])
  assert.equal(outputs[`cases/${c.cases[0].id}.json`], undefined)
})
test('only a clear rejection by gh is a contradiction', () => {
  for (const s of ['\nError: verifying with issuer "sigstore.dev"\n', 'Error: expected SourceRepositoryDigest to be aa, got bb']) assert.equal(rejected(s), true)
  for (const s of ['error creating Sigstore verifier: no valid Sigstore verifiers could be initialized', 'Error: no attestations found', 'Error: HTTP 404: Not Found', '']) assert.equal(rejected(s), false)
})
test('a manifest cannot be built when a file it rests on is absent or different', () => {
  const report = reportFor(catalog), first = report.attempts[0].files[0].path
  const all = { ...Object.fromEntries(report.attempts.flatMap(a => a.files.map(f => [f.path, Buffer.from('{}')]))), 'catalog.json': catalogBytes, 'results.json': Buffer.from(canonical(report)) }
  const build = files => buildManifest({ files, reportId: 'HUB-R0001', sequence: 1, previousManifestDigest: null, run: { startBlock: 1, endBlock: 2 }, sourceRevision: 'a'.repeat(40), release, runIds: ['run-1'], observedAt: '2026-12-23T01:00:00Z', validUntil: '2027-01-10T00:00:00Z', limitations: ['Synthetic example.'] })
  const { [first]: _, ...without } = all
  const old = structuredClone(report); old.attempts[0].observedAt = '2026-11-01T00:00:00Z'
  assert.throws(() => build({ ...all, 'results.json': Buffer.from(canonical(old)) }), /validity period/)
  const trust = parseStrict(readFileSync(new URL('../policy/trust.json', import.meta.url)))
  assert.ok(catalog.expiry.maxAgeDays <= trust.maxAssessmentAgeDays)
  assert.ok(build(all)); assert.throws(() => build(without), /not listed/); assert.throws(() => build({ ...all, [first]: Buffer.from('[]') }), /not listed/)
})
test('the time that a slow deployment read takes counts as age', async () => {
  for (const [delay, status] of [[0, 'match'], [170, 'match'], [190, 'unknown']]) {
    let time = NOW
    const out = await verifyEvidence(...published({ adapters: { now: () => time, deployment: () => { const seen = { ...live(), observedAt: NOW }; time += delay; return seen } } }))
    assert.equal(out.dimensions.code.status, status, String(delay))
  }
})
