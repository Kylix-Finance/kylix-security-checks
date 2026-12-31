import { readFileSync } from 'node:fs'
import { canonical, digest, parseStrict } from './canonical.mjs'

// Only approved public settings digests and build identifiers. Never store raw settings.
// A dated baseline alone is not an observation of the running service.
const policy = parseStrict(readFileSync(new URL('../policy/services.json', import.meta.url)))
const roles = ['oracle-a', 'oracle-b', 'api', 'rewards', 'staking', 'worker', 'web']
export const serviceNames = roles.map(role => 'service-' + role)
const sha = s => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s) && s !== '0'.repeat(64)
const valid = r => r && typeof r.commit === 'string' && /^[a-f0-9]{40}$/.test(r.commit) &&
  r.commit !== '0'.repeat(40) && sha(r.configDigest)
// Without an approved baseline a service can never be confirmed.
export const withoutBaseline = () => roles.filter(role => !valid(policy[role])).map(role => 'service-' + role)

// What was seen, also without a baseline. Two readings of one service that differ mean that it changed.
export function changedServices(before, after) {
  return roles.filter(role => valid(before[role]) && valid(after[role]) &&
    (before[role].commit !== after[role].commit || before[role].configDigest !== after[role].configDigest))
}

export function compareServices(baseline, observed, now) {
  const components = {}, differences = [], missing = []
  for (const role of roles) {
    const approved = baseline[role], current = observed[role]
    const age = now - current?.timestamp
    let value = null
    if (!valid(approved) || !valid(current) || !Number.isSafeInteger(now) || !Number.isSafeInteger(current.timestamp) || current.timestamp <= 0 || !Number.isSafeInteger(age) || age < 0 || age > 180) missing.push(role)
    else {
      value = digest(canonical({ commit: current.commit, configDigest: current.configDigest }))
      if (current.commit !== approved.commit || current.configDigest !== approved.configDigest) differences.push(role)
    }
    components['service-' + role] = { category: 'service-configuration', value }
  }
  return { components, differences, missing }
}

export async function services() {
  const observed = {}
  for (const lane of ['a','b']) {
    try {
      const res = await fetch('https://app.kylix.finance/oracle/' + lane + '/v1/health',
        { redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(15000) })
      if (res.status !== 200) continue
      const { release, timestamp } = await res.json()
      observed['oracle-' + lane] = { ...release, timestamp }
    } catch { /* Unavailable stays unknown. */ }
  }
  // Other roles need approved live sources before the official assessment.
  return { ...compareServices(policy, observed, Math.floor(Date.now() / 1000)), observed }
}

// A public summary must be reviewed against the underlying operator record.
// Only the fields below are exported. The summary cannot verify attribution on its own.
export function recoveryEvidence(record, build, approved = policy, control = 'SEC-19') {
  const price = control === 'SEC-02'
  const visible = price ? 'priced' : 'position'
  const validTime = t => typeof t === 'string' && t.length === 24 && Number.isFinite(Date.parse(t)) && new Date(t).toISOString() === t
  const validBlock = n => Number.isSafeInteger(n) && n > 0
  if ((!price && control !== 'SEC-19') || !record || !['isolated', 'incident'].includes(record.environment) ||
      !sha(record.sourceDigest) || !sha(record.operatorRecordDigest) ||
      !sha(build) || build !== record.browser || !sha(record.expectedDigest) ||
      record.expectedDigest !== record.visibleDigest || !validTime(record.started) ||
      !validTime(record.firstVisible) || record.started >= record.firstVisible || Date.parse(record.firstVisible) > Date.now() ||
      !validBlock(record.initialBlock) || !validBlock(record.finalizedBlock) ||
      record.finalizedBlock <= record.initialBlock || !sha(record.finalizedHash) ||
      record.action !== (price ? 'read-price' : 'read-position') || !Array.isArray(record.restored) ||
      record.restored.length !== roles.length || Object.keys(approved).length !== roles.length) throw new Error('Incomplete service recovery record')
  const restored = roles.map(role => {
    const row = record.restored.find(r => r?.role === role)
    if (!valid(approved[role]) || !valid(row) || row.configDigest !== approved[role].configDigest ||
        row.commit !== approved[role].commit || !validTime(row.at) ||
        row.at < record.started || row.at > record.firstVisible) throw new Error('Missing or inconsistent recovery dependency')
    return { role, at: row.at, commit: row.commit, configDigest: row.configDigest }
  })
  const { environment, sourceDigest, operatorRecordDigest, browser, action, started, firstVisible,
    initialBlock, finalizedBlock, finalizedHash, expectedDigest, visibleDigest } = record
  // Compare the reviewed, redacted samples. Keep the original operator files private.
  const { samples, routes, opened } = record
  const same = (a, b) => a.height === b.height && a.hash === b.hash && a.resultDigest === b.resultDigest
  if (!Array.isArray(samples) || samples.length < 3) throw new Error('Missing recovery samples')
  if (samples.some(row => price ? row?.repaymentAvailable !== true : row?.repaymentAvailable != null))
    throw new Error('Inconsistent recovery action')
  const first = samples[0], last = samples.at(-1)
  if (!validTime(opened) || first?.state !== visible || first.height !== initialBlock || !sha(first.hash) ||
      !sha(first.resultDigest) || !validTime(first.at) || first.at >= started ||
      last?.state !== visible || last.at !== firstVisible || last.height !== finalizedBlock ||
      last.hash !== finalizedHash || first.hash === last.hash || last.resultDigest !== visibleDigest)
    throw new Error('Inconsistent recovery boundaries')
  let outage, previous = first.at
  for (const row of samples.slice(1, -1)) {
    if (!validTime(row?.at) || row.at <= previous || row.at < started || row.at >= firstVisible)
      throw new Error('Unordered recovery samples')
    previous = row.at
    if (row.state === 'stale' && validBlock(row.height) && sha(row.hash) && sha(row.resultDigest) &&
        (row.height < initialBlock || same(row, first))) continue
    if (row.state !== (price ? 'price-unavailable' : 'unavailable') || row.height !== null || row.hash !== null || row.resultDigest !== null)
      throw new Error('Inconsistent recovery sample')
    outage ??= row.at
  }
  if (!outage || !restored.some(row => row.at >= outage && (!price || row.role.startsWith('oracle-')))) throw new Error('No outage during recovery')
  for (const name of ['route-a', 'route-b']) {
    const { initial, final } = routes?.[name] ?? {}
    if (!initial || !final || !same(initial, first) || !same(final, last) ||
        !validBlock(initial.finalizedHeight) || !validBlock(final.finalizedHeight) ||
        initial.finalizedHeight < initialBlock || final.finalizedHeight < finalizedBlock ||
        initial.finalizedHeight > final.finalizedHeight || !validTime(initial.at) || initial.at < opened || initial.at > first.at ||
        !validTime(final.at) || final.at <= started || final.at < outage || final.at > firstVisible)
      throw new Error('Inconsistent recovery route')
  }
  return { ...(price ? { repaymentAvailable: true } : {}), outage, environment, sourceDigest, operatorRecordDigest, browser, action, started, firstVisible, restored,
    initialBlock, finalizedBlock, finalizedHash, expectedDigest, visibleDigest, elapsedMs: Date.parse(firstVisible) - Date.parse(started) }
}
