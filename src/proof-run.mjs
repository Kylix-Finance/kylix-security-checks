import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { canonical, digest, parseStrict } from './canonical.mjs'
import { suiteBytes } from './suite.mjs'

// This list is local to the reviewed checkout. Never run commands, URLs or paths
// from a report, including one with a valid signature.
const root = new URL('../', import.meta.url)
const read = path => readFileSync(new URL(path, root))
const browser = parseStrict(read('proofs/sec-22/bf266940.json'))
const recovery = parseStrict(read('proofs/sec-19/observations.json'))
const kinds = { TEST: 'implementation-fixture', HUB: 'finalized-hub-observation', OPS: 'operator-observation' }
const tests = {
  '03': ['borrowLimit'],
  '04': ['withdrawDOT', 'withdrawUSDC', 'withdrawUSDt', 'collateralLimit'],
  '05': ['depositDOT', 'depositUSDC', 'depositUSDt'],
  '06': ['dotRefund', 'repayments'],
  '09': ['everyOperationHappens', 'lendersLoseEverythingDot', 'lendersLoseEverythingUsdc', 'lendersLoseEverythingUsdt'],
  '10': ['poolLimits'],
  '11': ['fundedUpgrade'],
  '17': ['elapsedInterest'],
  '24': ['haltAndReopen', 'riskPause']
}
const transfers = {
  '04': [24730299], '05': [24730225], '12': [24730186, 24730225], '21': [24730225, 24730299]
}
const operations = { '10': [24225799], '11': [24346966], '24': [24220729, 24225799] }
const plan = [
  ...Object.keys(tests).map(id => [id, 'TEST']),
  ...Object.keys({ ...transfers, ...operations }).map(id => [id, 'HUB']),
  ['19', 'OPS'], ['22', 'OPS']
]
const idOf = ([id, type]) => 'HUB-SEC-' + id + '-' + type
const pendingId = 'HUB-SEC-19-SERVICES'
export const second = 'HUB-CHECK-2'
export const firstManifest = '63968178b5ed9826a34f9e50eb3bbe2ff573d9c90cf51360ee76fc7482685c26'
export const browserComponent = { component: 'browser-wasm', category: 'wallet-build', value: browser.builtBrowser }

export function checkSuite(catalog) {
  assert.equal(catalog.campaignId, second)
  const input = suiteBytes()
  assert.equal(input, read('evidence/suite.json').toString(), 'Rebuild and review the proof suite after a change')
  const cases = catalog.cases.filter(c => c.evidenceKind !== 'model')
  assert.deepEqual(cases.map(c => c.id).sort(), [...plan.map(idOf), pendingId].sort(), 'Unexpected proof selection')
  for (const c of cases) {
    const [, , id, type] = c.id.split('-')
    assert.deepEqual(c.controls, ['SEC-' + id])
    assert.equal(c.evidenceKind, type === 'SERVICES' ? kinds.OPS : kinds[type])
    assert.equal(c.reproducibility, c.id === pendingId ? 'unavailable' : 'public')
    assert.deepEqual(c.fixture, { path: 'evidence/suite.json', sha256: digest(input), size: Buffer.byteLength(input) })
  }
}

// The historical checks use two native providers for inclusion. Ethereum
// balances, settings and contract code come from one public Ethereum RPC.
function run(id) {
  const args = id === 'providers' ? ['proofs/sec-21/providers.mjs'] : ['proofs/sec-' + id + '/run.mjs']
  if (id === '22') args.push('https://app.kylix.finance/')
  const child = spawnSync(process.execPath, args, {
    cwd: root, encoding: 'utf8', timeout: 2400000,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, NO_COLOR: '1' }
  })
  // Raw diagnostics may contain provider or machine details. Never publish them.
  if (child.status !== 0 || !child.stdout.trimEnd().split('\n').at(-1).startsWith('PASSED:')) {
    throw new Error('Could not confirm public proof ' + id + '. Repeat its command locally.')
  }
  return child.stdout
}

// Retain the reproducible observations, leaving out changing head heights,
// machine paths and gas measurements. Each script asserts its full result.
export function observations(runOne) {
  const included = runOne('providers')
  const byId = new Map()
  const outputs = new Map()
  for (const [id, type] of plan) {
    if (!outputs.has(id)) outputs.set(id, runOne(id))
    const log = outputs.get(id)
    let observed
    if (type === 'TEST') {
      const names = [...log.matchAll(/^\s*\[PASS\] (test_\w+)\(\)/gm)].map(m => m[1]).sort()
      assert.deepEqual(names, [...tests[id], 'settingsAreTheLiveOnes'].map(n => 'test_' + n).sort())
      observed = { tests: names }
      if (id === '09') {
        assert.match(log, /\[PASS\] testFuzz_everyRemainderIsSmallAndAccountedFor\(uint256\) \(runs: 256,/)
        assert.match(log, /PASSED: 6 tests on the live code, and 7 of 7 bugs noticed/)
        observed.roundingHistories = 256
        observed.alteredCopiesRejected = 7
      }
    } else if (type === 'HUB' && transfers[id]) {
      const blocks = transfers[id].map(height => {
        const lines = included.split('\n').filter(line => line.startsWith(height + ' '))
        assert.equal(lines.length, 2)
        assert.equal(lines[0], lines[1])
        assert.match(lines[0], /^\d+ 0x[0-9a-f]{64} 0x[0-9a-f]{64}$/)
        const [, block, transaction] = lines[0].split(' ')
        return { height, block, transaction }
      })
      if (id === '12') {
        assert.match(log, /USDC allowance in raw units: 0 -> 100000 -> 100000 -> 0$/m)
        observed = { blocks, allowanceRaw: [0, 100000, 100000, 0] }
      } else {
        const changes = transfers[id].map(height => {
          const sign = height === 24730225 ? '' : '-'
          const cash = sign + '100000', shares = sign + '100000000000000000000000'
          assert.ok(log.split('\n').includes('Block ' + height + ' raw USDC change in pool cash ' + cash + ' wallet share change ' + shares))
          return { height, cash, shares }
        })
        observed = { blocks, changes }
      }
    } else if (type === 'HUB') {
      assert.match(log, /18 authority readings and timelock code matched/)
      const rows = [...log.matchAll(/^([A-Za-z]+\([a-z0-9,]+\)) at block (\d+) (0x[0-9a-f]{64}) verified on two native providers and 1 Ethereum endpoint\(s\)$/gm)]
      assert.deepEqual(rows.map(m => Number(m[2])), operations[id])
      observed = { authorityReads: 18, operations: rows.map(([, method, height, transaction]) => ({ method, height: Number(height), transaction })) }
    } else if (id === '19') {
      for (const c of recovery.cases) assert.ok(log.split('\n').includes(c.scenario + ' ' + c.restoredMs + ' ms'))
      observed = recovery
    } else {
      assert.ok(log.split('\n').includes('Browser SHA-256: ' + browser.builtBrowser))
      assert.ok(log.split('\n').includes('Operator observation: ' + browser.observed))
      observed = browser
    }
    byId.set(idOf([id, type]), observed)
  }
  return byId
}

export function runProofs(catalog) {
  checkSuite(catalog)
  return observations(run)
}

const descriptions = {
  'implementation-fixture': 'Local examples using contract code read from finalized Hub blocks',
  'finalized-hub-observation': 'Historical finalized Hub records and end-of-block state',
  'operator-observation': 'Recorded operator measurements'
}

// Use exactly the same serialization when repeating a published observation.
function repeated(c, data) {
  const path = 'evidence/' + c.id + '.json'
  const bytes = Buffer.from(canonical({ caseId: c.id, inputDigest: c.fixture.sha256, observed: data.get(c.id) }))
  const fields = {
    environment: descriptions[c.evidenceKind],
    command: 'node src/repeat-proofs.mjs',
    observed: 'Matched the recorded checks for ' + c.title,
    result: 'passed', reason: null, disclosure: 'public',
    files: [{ path, size: bytes.length, sha256: digest(bytes) }]
  }
  return { path, fields, bytes }
}

export function addProofs(catalog, data, attempts, outputs) {
  for (const c of catalog.cases.filter(c => c.evidenceKind !== 'model')) {
    const a = attempts.find(r => r.caseId === c.id)
    if (c.id === pendingId) {
      Object.assign(a, { environment: 'Service measurements unavailable', command: 'No full service run', reason: 'Recovery across the full set of services has not been measured.' })
      continue
    }
    const { path, fields, bytes } = repeated(c, data)
    Object.assign(a, fields)
    outputs[path] = bytes
  }
}

export function sameProofs(catalog, data, attempts, files) {
  const verified = []
  for (const c of catalog.cases.filter(c => c.evidenceKind !== 'model')) {
    const rows = attempts.filter(r => r.caseId === c.id)
    if (rows.length !== 1) return null
    const [a] = rows
    if (c.id === pendingId) {
      if (a.result !== 'pending' || a.observed !== null || a.files.length || a.disclosure !== 'withheld') return null
      continue
    }
    const { path, fields, bytes } = repeated(c, data)
    if (!bytes.equals(files.get(path) ?? Buffer.alloc(0))) return null
    if (Object.entries(fields).some(([key, value]) => canonical(a[key]) !== canonical(value))) return null
    verified.push(a.attemptId)
  }
  return verified
}
