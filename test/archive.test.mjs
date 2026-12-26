import test from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { audit, publish as store, readIndex, restore, stage } from '../src/archive.mjs'
import { append, checkHistory, entryDigest } from '../src/history.mjs'
import { canonical, digest } from '../src/canonical.mjs'
import { manifestStub, receiptFor } from './helpers.mjs'

const root = mkdtempSync(join(tmpdir(), 'kylix-archive-'))
test.after(() => rmSync(root, { recursive: true, force: true }))
let n = 0
const publish = (d, e, files, write) => store(d, e, files, { receipt: receiptFor(e), write })
const m1 = manifestStub('C1', 'HUB-R0001', ['results 1']), m2 = manifestStub('C2', 'HUB-R0002', ['r2'])
const dir = () => join(root, `a${++n}`)
const at = '2026-12-23T00:00:00Z'
const entry = over => ({ campaignId: 'C1', reportId: null, artifact: null, files: [], supersedes: null, reason: null, recordedAt: at, ...over })
const scope = (campaignId, bytes) => entry({ kind: 'scope', campaignId, artifact: digest(bytes) })
const report = (campaignId, reportId, bytes, over) => entry({ kind: 'report', campaignId, reportId, artifact: digest(bytes), ...over })
const seeded = () => {
  const d = dir()
  publish(d, scope('C1', 'scope 1'), ['scope 1'])
  publish(d, report('C1', 'HUB-R0001', m1), [m1, 'results 1'])
  return d
}

test('an unreported or cancelled campaign stays visible', () => {
  const d = seeded()
  publish(d, scope('C2', 'scope 2'), ['scope 2'])
  assert.deepEqual(checkHistory(readIndex(d)).openCampaigns, ['C2'])
  publish(d, entry({ kind: 'cancellation', campaignId: 'C2', reason: 'Runner failed' }), [])
  const out = checkHistory(readIndex(d))
  assert.deepEqual([out.openCampaigns, out.cancelledCampaigns], [[], ['C2']])
  assert.throws(() => publish(d, report('C2', 'HUB-R0002', m2), [m2, 'r2']), /no open scope/)
  assert.throws(() => publish(d, report('C9', 'HUB-R0009', manifestStub('C9', 'HUB-R0009')), [manifestStub('C9', 'HUB-R0009'), 'results']), /no open scope/)
})
test('a removed entry, a fork and an older history are detected', () => {
  const d = seeded(), index = readIndex(d), head = checkHistory(index).head
  assert.equal(checkHistory(index).freshness.status, 'unknown')
  assert.equal(checkHistory(index, head).freshness.status, 'match')
  assert.equal(checkHistory({ ...index, entries: index.entries.slice(0, 1) }, head).freshness.status, 'mismatch')
  const cut = structuredClone(index); cut.entries.shift(); cut.entries[0].sequence = 1
  assert.throws(() => checkHistory(cut), /does not follow/)
  const fork = append({ schemaVersion: 1, entries: index.entries.slice(0, 1) }, { ...report('C1', 'HUB-R0001', 'other'), files: [digest('other')] })
  assert.equal(checkHistory(fork, head).freshness.status, 'mismatch')
  const twice = structuredClone(index); twice.entries[1].sequence = 1
  assert.throws(() => checkHistory(twice), /sequence/)
})
test('a withdrawn or corrected report stays in the history and is no longer current', () => {
  const d = seeded()
  assert.equal(checkHistory(readIndex(d)).current, 'HUB-R0001')
  publish(d, scope('C2', 's2'), ['s2'])
  publish(d, report('C2', 'HUB-R0002', m2, { supersedes: 'HUB-R0001' }), [m2, 'r2'])
  assert.equal(checkHistory(readIndex(d)).current, 'HUB-R0002')
  publish(d, entry({ kind: 'withdrawal', campaignId: 'C2', reportId: 'HUB-R0002', reason: 'Wrong input' }), [])
  const out = checkHistory(readIndex(d))
  assert.equal(out.current, null); assert.deepEqual(out.withdrawn, { 'HUB-R0002': 'Wrong input' })
  assert.equal(readIndex(d).entries.length, 5)
  assert.throws(() => publish(d, entry({ kind: 'withdrawal', campaignId: 'C2', reportId: 'HUB-R0002', reason: 'Again' }), []), /unknown report/)
})
test('an interrupted upload keeps the previous release, and a retry finishes once', () => {
  const d = seeded(), before = readIndex(d)
  publish(d, scope('C2', 's2'), ['s2'])
  const scoped = readIndex(d)
  let writes = 0
  const failing = (path, bytes) => { if (++writes === 2) throw new Error('Connection lost'); writeFileSync(path, bytes) }
  const next = report('C2', 'HUB-R0002', m2)
  assert.throws(() => publish(d, next, [m2, 'r2'], failing), /Connection lost/)
  assert.deepEqual(readIndex(d), scoped); assert.notDeepEqual(before, scoped)
  publish(d, next, [m2, 'r2'])
  const done = readIndex(d)
  assert.deepEqual(publish(d, next, [m2, 'r2']), done)
  assert.equal(done.entries.length, 4)
  assert.throws(() => publish(d, report('C2', 'HUB-R0002', manifestStub('C2', 'HUB-R0002', ['x'])), [manifestStub('C2', 'HUB-R0002', ['x']), 'x']), /no open scope/)
  assert.throws(() => publish(dir(), scope('C1', 'absent'), ['other']), /missing/)
})
test('missing and damaged files are listed, and one intact copy of each restores everything', () => {
  const a = seeded(), b = dir(); cpSync(a, b, { recursive: true })
  const head = checkHistory(readIndex(a)).head
  const [first, second] = readdirSync(join(a, 'blobs'))
  unlinkSync(join(a, 'blobs', first)); writeFileSync(join(b, 'blobs', second), 'damaged')
  assert.deepEqual(audit(a).problems, [{ digest: first, problem: 'missing' }])
  assert.deepEqual(audit(b).problems, [{ digest: second, problem: 'damaged' }])
  const out = restore([a, b], dir(), head)
  assert.deepEqual([out.problems, out.history.freshness.status], [[], 'match'])
  unlinkSync(join(b, 'blobs', first))
  assert.throws(() => restore([a, b], dir(), head), /No intact copy/)
  assert.throws(() => restore([a], dir(), { ...head, digest: '0'.repeat(64) }), /checkpoint/)
  assert.throws(() => restore([a], dir()), /checkpoint/)
  assert.equal(entryDigest(readIndex(b).entries.at(-1)), head.digest)
})
test('a report becomes current only after its Hub record is verified', () => {
  const d = seeded(); publish(d, scope('C2', 's2'), ['s2'])
  const next = report('C2', 'HUB-R0002', m2)
  stage(d, [m2, 'r2'])
  assert.equal(checkHistory(readIndex(d)).current, 'HUB-R0001')
  for (const receipt of [null, { ...receiptFor(next), status: 'unknown' }, receiptFor({ ...next, artifact: digest('other') }), receiptFor({ ...next, kind: 'scope' })]) assert.throws(() => store(d, next, [m2, 'r2'], { receipt }), /not verified/)
  assert.equal(checkHistory(readIndex(d)).current, 'HUB-R0001')
  publish(d, next, [m2, 'r2']); assert.equal(checkHistory(readIndex(d)).current, 'HUB-R0002')
})
test('two publications cannot run at once, and a failed one releases its lock', () => {
  const d = seeded(); let second
  publish(d, scope('C2', 's2'), ['s2'], (path, bytes) => { if (path.endsWith('index.json')) { try { publish(d, scope('C3', 's3'), ['s3']) } catch (e) { second = e } } writeFileSync(path, bytes) })
  assert.match(second.message, /Another publication/)
  publish(d, scope('C3', 's3'), ['s3'])
  assert.deepEqual(readIndex(d).entries.map(e => e.campaignId), ['C1', 'C1', 'C2', 'C3'])
})
test('an archive without every file of the report is refused and reported', () => {
  const d = seeded(); publish(d, scope('C2', 's2'), ['s2'])
  assert.throws(() => publish(d, report('C2', 'HUB-R0002', m2), [m2]), /Files are missing/)
  assert.throws(() => publish(d, report('C2', 'HUB-R0002', m1), [m1, 'results 1']), /another report/)
  const index = readIndex(d); index.entries[1].files = [digest(m1)]; index.entries[2].previous = entryDigest(index.entries[1])
  writeFileSync(join(d, 'index.json'), canonical(index))
  assert.deepEqual(audit(d).problems, [{ digest: digest('results 1'), problem: 'not listed' }])
})
test('a restore keeps a later withdrawal and refuses copies that disagree', () => {
  const a = seeded(), b = dir(), c = dir(); cpSync(a, b, { recursive: true }); cpSync(a, c, { recursive: true })
  const head = checkHistory(readIndex(a)).head
  publish(b, entry({ kind: 'withdrawal', campaignId: 'C1', reportId: 'HUB-R0001', reason: 'Wrong input' }), [])
  assert.equal(restore([a, b], dir(), head).history.current, null)
  publish(c, scope('C2', 's2'), ['s2'])
  assert.throws(() => restore([a, b, c], dir(), head), /newer checkpoint/)
})
test('a restore waits for a running publication and refuses an incomplete history', () => {
  const a = seeded(), head = checkHistory(readIndex(a)).head, target = dir()
  stage(target, ['x']); writeFileSync(join(target, 'index.lock'), '1')
  assert.throws(() => restore([a], target, head), /Another publication/)
  const index = readIndex(a); index.entries[1].files = [digest(m1)]
  writeFileSync(join(a, 'index.json'), canonical(index))
  assert.throws(() => restore([a], dir(), checkHistory(index).head), /does not list/)
})
test('a file that cannot be read is damage, not a crash', () => {
  const a = seeded(), b = dir(); cpSync(a, b, { recursive: true })
  const sha = digest('results 1'); unlinkSync(join(a, 'blobs', sha)); mkdirSync(join(a, 'blobs', sha))
  assert.deepEqual(audit(a).problems, [{ digest: sha, problem: 'damaged' }])
  assert.deepEqual(restore([a, b], dir(), checkHistory(readIndex(a)).head).problems, [])
})
test('free text that looks like a date is only text', () => {
  const d = seeded(); publish(d, scope('C2', 's2'), ['s2'])
  publish(d, entry({ kind: 'cancellation', campaignId: 'C2', reason: '2026-02-31T00:00:00Z' }), [])
  assert.equal(readIndex(d).entries.length, 4); assert.deepEqual(audit(d).problems, [])
})
