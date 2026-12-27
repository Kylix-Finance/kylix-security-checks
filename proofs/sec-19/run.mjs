import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'

const load = file => JSON.parse(readFileSync(new URL(file, import.meta.url)))
const record = load('./observations.json')
const release = load('../sec-22/bf266940.json')

function check(r) {
  assert.equal(r.revision, release.source, 'release revision')
  assert.equal(r.browser, release.builtBrowser, 'browser digest')
  const seconds = (Date.parse(r.afterReleaseCheck) - Date.parse(r.serviceActive)) / 1000
  assert.ok(seconds >= 0 && Date.parse(r.afterReleaseCheck) < Date.parse(release.observed), 'release chronology')
  assert.equal(r.releaseCheck, 'passed', 'release result')
  assert.deepEqual(r.cases.map(c => c.scenario), ['offline', 'runtime-offline', 'manifest-offline', 'manifest-throttled'])
  for (const c of r.cases) {
    assert.equal(c.initialWalletEnabled, false, 'wallet before recovery')
    assert.equal(c.initialSnapshots, 0, 'snapshot before recovery')
    assert.equal(c.afterBlock, 24458994, 'replayed block')
    assert.equal(c.afterWalletEnabled, true, 'wallet after recovery')
    assert.equal(c.walletCalls, 0, 'wallet calls')
    const timeout = c.scenario === 'manifest-throttled' ? 20000 : 10000
    assert.ok(Number.isInteger(c.restoredMs) && c.restoredMs > 0 && c.restoredMs <= timeout, 'recovery time')
  }
  const reads = r.throttleReadsMs
  assert.equal(reads.length, 4)
  assert.equal(reads[0], 0)
  assert.ok(reads.every((t, i) => Number.isInteger(t) && (!i || t >= reads[i - 1])), 'read order')
  assert.ok(reads[2] < 2000 && reads[3] >= 12000, 'retry delay')
  return seconds
}

const elapsed = check(record)
for (const [label, change] of [
  ['wallet before recovery', r => { r.cases[0].initialWalletEnabled = true }],
  ['replayed block', r => { r.cases[1].afterBlock++ }],
  ['recovery time', r => { r.cases[2].restoredMs = 10001 }],
  ['retry delay', r => { r.throttleReadsMs[3] = 11999 }],
  ['release result', r => { r.releaseCheck = 'incomplete' }],
]) {
  const copy = structuredClone(record)
  change(copy)
  assert.throws(() => check(copy), e => e.code === 'ERR_ASSERTION' && e.message.split('\n')[0] === label)
}
console.log('Seconds between service activation and release check record:', elapsed)
for (const c of record.cases) console.log(c.scenario, c.restoredMs, 'ms')
console.log('PASSED: saved release and browser recovery observations, five altered copies rejected')
